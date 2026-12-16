import * as THREE from './vendor/three.module.min.js';

// Original, articulated scene assets for the selected forest-survival art direction.
// No network models or shared disposable materials are used by this scene.
const clamp = THREE.MathUtils.clamp;
export const blend = (start, end, value) => { const t = clamp((value - start) / (end - start), 0, 1); return t * t * (3 - 2 * t); };
const cloth = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: .91, metalness: 0, ...extra });
function mesh(parent, geometry, material, position = [0, 0, 0]) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(...position); object.castShadow = true; object.receiveShadow = true; parent.add(object); return object;
}
const box = (parent, size, material, at) => mesh(parent, new THREE.BoxGeometry(...size), material, at);
const sphere = (parent, radius, material, at, detail = 16) => mesh(parent, new THREE.SphereGeometry(radius, detail, 12), material, at);
const capsule = (parent, radius, length, material, at) => mesh(parent, new THREE.CapsuleGeometry(radius, Math.max(.01, length - 2 * radius), 5, 12), material, at);
export const SURVIVAL_REGIONS = { A: [0, 0], B: [-5.8, -4.4], C: [6.2, -4.5], D: [6, 4.2], E: [-5.8, 4.1] };
const REGIONS = SURVIVAL_REGIONS;
// Keep supporting actors clear of the close-up camera and the caption.
const DEMO_MARKS = { ...REGIONS, C: [7.68, -2.25], E: [-6.36, 1.88] };
const PALETTE = [0xff680b, 0xfff7df, 0x05c6af, 0xffbf14, 0xb85dff, 0xf14267, 0x1582fb, 0x88d030];

// Pack rigid, opaque panels into one vertex-coloured mesh per moving part.
// Keep joints, glass, LEDs, textured surfaces and instanced plants independent.
function packPanels(group) {
  const parts = group.children.filter(child => child.isMesh && !child.isInstancedMesh &&
    child.material.isMeshStandardMaterial && !child.material.map && child.material.side === THREE.FrontSide &&
    child.material.roughness >= .3 && child.castShadow && child.geometry.index);
  if (parts.length < 2) return;
  const vertices = parts.reduce((sum, part) => sum + part.geometry.attributes.position.count, 0);
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(vertices * 3), normals = new Float32Array(vertices * 3);
  const colors = new Float32Array(vertices * 3), indices = [];
  let offset = 0;
  for (const part of parts) {
    part.updateMatrix();
    const g = part.geometry.applyMatrix4(part.matrix);
    positions.set(g.attributes.position.array, offset * 3);
    normals.set(g.attributes.normal.array, offset * 3);
    for (const index of g.index.array) indices.push(index + offset);
    for (let i = 0; i < g.attributes.position.count; i++) part.material.color.toArray(colors, (offset + i) * 3);
    offset += g.attributes.position.count;
    part.removeFromParent();
    g.dispose();
  }
  for (const [key, data] of Object.entries({position:positions, normal:normals, color:colors})) {
    geometry.setAttribute(key, new THREE.BufferAttribute(data, 3));
  }
  geometry.setIndex(indices);
  const material = parts[0].material.clone();
  material.color.set(0xffffff); material.vertexColors = true;
  mesh(group,geometry,material);
}

function seeded(seed = 2781) { return () => { seed = seed * 16807 % 2147483647; return seed / 2147483647; }; }
function terrainTexture() {
  const random = seeded(88), size = 1536;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  // Paint in world coordinates so both the overview and close-up share the same paths.
  ctx.translate(size / 2, size / 2); ctx.scale(size / 25, size / 25);
  ctx.fillStyle = '#77ae49'; ctx.fillRect(-13,-13,26,26);
  function patch(x, z, radius, color) {
    const tint = ctx.createRadialGradient(x,z,0,x,z,radius);
    tint.addColorStop(0,color); tint.addColorStop(1,color + '00');
    ctx.fillStyle = tint; ctx.fillRect(x-radius,z-radius,radius*2,radius*2);
  }
  for (let i = 0; i < 480; i++) {
    patch(random()*24-12,random()*24-12,.25+random()*1.6,['#35734a','#afd040','#4d983d'][i%3]);
  }
  for (let i = 0; i < 130; i++) {
    const t = i/129;
    for (const [x,z] of Object.values(REGIONS).slice(1)) {
      const y = z * t + Math.sin(t * 6.28) * .22;
      patch(x*t + .4*(1-t), y, .44+random()*.19, i%2 ? '#db995e' : '#deb171');
    }
    patch(.6+1.38*Math.cos(t*Math.PI*2), .76*Math.sin(t*Math.PI*2), .5+random()*.43, '#d9a266');
  }
  patch(.6,0,1.85,'#e5ac73'); patch(.5,0,1.26,'#e6bb82');
  for (let i = 0; i < 31000; i++) {
    const radius = .009 + random()**3*.066;
    ctx.fillStyle = i%2 ? '#fff8c737' : '#5c451625';
    ctx.beginPath();
    ctx.ellipse(random()*19-9.5,random()*17-8.5,radius,radius*.56,random()*3,0,Math.PI*2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping; texture.anisotropy = 4;
  texture.repeat.setScalar(70 / 25); texture.offset.set(-.9,-.9);
  return texture;
}

// A soft contact patch keeps the feet grounded even when mobile shadows are disabled.
function contact(parent, x, z, width, depth, opacity = .46) {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d'), gradient = ctx.createRadialGradient(32,32,0,32,32,32);
  gradient.addColorStop(0,'#351a17'); gradient.addColorStop(.45,'#36181382'); gradient.addColorStop(1,'#36181300');
  ctx.fillStyle = gradient; ctx.fillRect(0,0,64,64);
  const material = new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(canvas), transparent:true, depthWrite:false, opacity});
  const shade = mesh(parent, new THREE.PlaneGeometry(width,depth),material,[x,.009,z]);
  shade.rotation.x = -Math.PI/2; shade.castShadow = shade.receiveShadow = false;
  return shade;
}

function pine(parent, x, z, scale, random, foliage) {
  const tree = new THREE.Group(); tree.position.set(x, 0, z); tree.scale.setScalar(scale); parent.add(tree);
  mesh(tree, new THREE.CylinderGeometry(.12, .23, 1.6, 9), cloth(0x875032), [0, .8, 0]);
  const hue = .31 + random() * .135;
  for (let i = 0; i < 4; i++) {
    const r = 1.13 - i * .184;
    const crown = new THREE.LatheGeometry([[0,0],[.84,.02],[1,.105],[.93,.23],[.56,.65],[.12,1.35],[0,1.43]]
      .map(([w,h]) => new THREE.Vector2(w * r, h)), 18);
    const p = crown.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const angle = Math.atan2(p.getZ(j), p.getX(j));
      p.setY(j, p.getY(j) + .09 * Math.cos(9 * angle) * Math.hypot(p.getX(j), p.getZ(j)));
    }
    crown.computeVertexNormals();
    const tier = mesh(tree, crown, cloth(new THREE.Color().setHSL(hue - i * .013, .59, .105 + i * .043)), [0, .68 + i * .64, 0]);
    tier.rotation.y = i * .55;
  }
  packPanels(tree);
  foliage.push({ tree, phase: random() * 8 });
}

// A shallow winding brook runs between clearings A and C/D.
function brook(root, random) {
  const center = z => 3.72 + .55 * Math.sin(z * .79);
  const vertices = [], indices = [];
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), cloth(0xffffff), 144);
  const dummy = new THREE.Object3D();
  for (let i = 0; i <= 72; i++) {
    const z = i * .35 - 12, k = i * 2;
    for (const side of [-1, 1]) {
      const x = center(z) + side * .72;
      vertices.push(x, .006, z);
      if (!i) continue;
      dummy.position.set(x, .02, z);
      dummy.scale.set(.15 + random() * .18, .08 + random() * .13, .25 + random() * .19);
      dummy.rotation.y = random(); dummy.updateMatrix();
      const index = side < 0 ? k - 2 : k - 1;
      stones.setMatrixAt(index, dummy.matrix);
      stones.setColorAt(index, new THREE.Color([0x778587, 0xa79b83, 0x729749, 0x577462][i % 4]));
    }
    if (i) indices.push(k-2,k,k-1,k-1,k,k+1);
  }
  stones.receiveShadow = true; root.add(stones);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.setIndex(indices); geo.computeVertexNormals();
  const colors = [];
  for (let i = 0; i < vertices.length / 3; i++) {
    const shade = new THREE.Color(0x068fbf).lerp(new THREE.Color(0x25e5d5),.55+.35*Math.sin(i*.36));
    colors.push(shade.r, shade.g, shade.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  mesh(root, geo, cloth(0xffffff, { roughness: .26, vertexColors:true })).castShadow = false;
  const glints = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ color: 0x96ffff }), 34);
  for (let i = 0; i < 34; i++) {
    const z = random() * 16 - 8;
    dummy.scale.set(.07 + random() * .28, .003, .018); dummy.position.set(center(z) + random() - .5, .015, z);
    dummy.rotation.y = 0; dummy.updateMatrix(); glints.setMatrixAt(i, dummy.matrix);
  }
  root.add(glints);
  const wood = cloth(0xb76c39), rail = cloth(0x804022);
  for (const z of [-2.05, 2.05]) {
    const x = center(z);
    for (let i = -5; i <= 5; i++) {
      const plank = box(root, [.235, .086, 1.04], i % 2 ? wood : cloth(0xe69853), [x + i * .24, .24 - i*i*.008, z]);
      plank.rotation.z = -i * .066;
    }
    for (const side of [-1, 1]) {
      for (const dx of [-1, 0, 1]) {
        const post = [x + dx, .32, z + side * .51];
        box(root, [.105,.69,.105], rail, post);
        box(root, [.135,.072,.135], wood, [post[0], .68, post[2]]);
      }
      box(root, [2.21,.085,.08], wood, [x,.59,z + side * .51]);
    }
  }
  return glints;
}

function meadow(root, random) {
  const petals = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), cloth(0xffffff), 3600);
  const dummy = new THREE.Object3D();
  let count = 0;
  function plant(x, y, z, w, h, d, tilt, color) {
    dummy.position.set(x,y,z); dummy.scale.set(w,h,d); dummy.rotation.set(0,random()*3,tilt); dummy.updateMatrix();
    petals.setMatrixAt(count, dummy.matrix); petals.setColorAt(count++, new THREE.Color(color));
  }
  for (let i = 0; i < 300; i++) {
    const x = random()*18 - 9, z = random()*15 - 8;
    if (Math.hypot(x+1.65,z+2.52) < 1.49 || Math.abs(x - 3.72 - .55*Math.sin(z*.79)) < .89 || Math.hypot(x-.6,z) < 1.95) continue;
    const s = .45 + random();
    for (let j = -2; j <= 2; j++) plant(x+j*.062, .082*s, z, .058*s, .192*s, .06*s, -j*.5, [0x508531,0x8aba34,0xc0d547][Math.abs(j)]);
    if (i % 3) continue;
    plant(x,.14*s,z,.022,.15*s,.022,0,0x56812f);
    for (let j = 0; j < 5; j++) plant(x+.062*Math.cos(j*1.257),.265*s,z+.062*Math.sin(j*1.257),.055,.036,.054,0,i%2 ? 0xfffbea : 0xff9a38);
    plant(x,.29*s,z,.045,.04,.045,0,0xffbf13);
  }
  // Bright little clusters frame the clearing without hiding the agents.
  for (const [x,z] of [[-1.56,.78],[2.35,1.45],[2.32,-1.72],[-.27,-2.16],[-5,3.2],[6.4,.68]]) {
    for (const [dx,s] of [[0,1],[.24,.61]]) {
      plant(x+dx,.117*s,z,.083*s,.17*s,.083*s,0,0xfff3c6);
      plant(x+dx,.25*s,z,.18*s,.12*s,.18*s,0,0xed4815);
      for (let i=0; i<5; i++) {
        plant(x+dx+.095*s*Math.cos(i*1.257),.34*s,z+.095*s*Math.sin(i*1.257),.028*s,.02*s,.028*s,0,0xfffce5);
      }
    }
    for (let j=0; j<8; j++) {
      const u=x+random()*.88-.34, v=z+random()*.34-.17;
      for (let i=-1; i<=1; i++) plant(u+i*.048,.069,v,.045,.129,.048,i*-.66,j%2?0x5fa32e:0x9bcc38);
    }
  }
  petals.count = count; petals.receiveShadow = true; root.add(petals);
}

function birch(parent, x, z, scale, random, foliage) {
  const tree = new THREE.Group(); tree.position.set(x, 0, z); parent.add(tree);
  mesh(tree, new THREE.CylinderGeometry(.055 * scale, .1 * scale, 2.4 * scale, 9), cloth(0xb5b7a3), [0, 1.2 * scale, 0]);
  for (let i = 0; i < 8; i++) {
    const angle = i * 2.4, y = (1.7 + (i % 3) * .31) * scale;
    const crown = mesh(tree, new THREE.IcosahedronGeometry(.5 * scale, 2), cloth([0x8a986c, 0x73895d, 0x92a174][i % 3]), [Math.cos(angle) * .38 * scale, y, Math.sin(angle) * .38 * scale]);
    crown.scale.set(.9, .65 + random() * .3, 1);
    box(tree, [.12 * scale, .025, .011], cloth(0x626957), [0, (.3 + i * .23) * scale, .08 * scale]);
  }
  packPanels(tree);
  foliage.push({ tree, phase: random() * 8 });
}

function tent(parent, x, z, rotation = 0) {
  const group = new THREE.Group(); group.position.set(x, .015, z); group.rotation.y = rotation; parent.add(group);
  group.scale.setScalar(1.21);
  const trim = cloth(0xffbe51), canvas = cloth(0x187772), wood = cloth(0x764121);
  contact(group,0,0,3,2.6);
  shell(group,[1.8,.128,1.45],.05,wood,[0,.055,0]);
  const shape = new THREE.Shape();
  shape.moveTo(-.89,0); shape.lineTo(.89,0); shape.lineTo(0,1.13); shape.closePath();
  mesh(group,new THREE.ShapeGeometry(shape),cloth(0x163f41, {side:THREE.DoubleSide}),[0,0,-.68]);
  for (const sign of [-1,1]) {
    shell(group,[.115,1.46,1.51],.05,canvas,[sign*.45,.55,0]).rotation.z = sign*.685;
    for (const dz of [-.65,.73]) {
      shell(group,[.14,1.49,.08],.035,trim,[sign*.45,.55,dz]).rotation.z = sign*.685;
    }
    const flap = new THREE.Shape();
    flap.moveTo(sign*.86,.09); flap.lineTo(0,1.12); flap.lineTo(sign*.52,.09); flap.closePath();
    mesh(group,new THREE.ShapeGeometry(flap),cloth(0x29908a, {side:THREE.DoubleSide}),[0,0,.705]);
    const peg = new THREE.Vector3(sign*1.19,.12,.91);
    capsule(group,.042,.24,wood,peg.toArray());
    const cord = new THREE.LineCurve3(new THREE.Vector3(sign*.45,.58,.74),peg);
    mesh(group,new THREE.TubeGeometry(cord,2,.012,5,false),trim);
  }
  shell(group,[.13,.12,1.68],.055,trim,[0,1.11,0]);
  const bulb = new THREE.MeshBasicMaterial({color:0xffec97});
  capsule(group,.018,.18,wood,[0,.98,.72]);
  sphere(group,.096,bulb,[0,.85,.72]);
  shell(group,[.66,.1,.89],.05,cloth(0xe97335),[0,.17,.18]);
  capsule(group,.09,.61,trim,[0,.29,-.19]).rotation.z = Math.PI / 2;
  packPanels(group);
}

function crate(parent, x, z, scale = 1) {
  const group = new THREE.Group(); group.position.set(x, .3 * scale, z); group.scale.setScalar(scale); group.rotation.y = .25; parent.add(group);
  const band = cloth(0x264045);
  shell(group,[.84,.49,.6],.064,cloth(0xc17736),[0,-.055,0]);
  shell(group,[.875,.15,.63],.04,cloth(0xe19948),[0,.224,0]);
  for (const dx of [-.31,.31]) shell(group,[.072,.616,.65],.032,band,[dx,0,0]);
  shell(group,[.17,.19,.06],.025,band,[0,.143,.315]);
  box(group,[.092,.04,.01],new THREE.MeshBasicMaterial({color:0x5af4ec}),[0,.147,.35]);
  packPanels(group);
}

function cabin(parent, x, z, scale = 1) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.scale.setScalar(scale); parent.add(group);
  const timber = cloth(0xcd8247), trim = cloth(0x703c27);
  box(group, [2.2, .15, 1.5], trim, [0, .12, 0]);
  box(group, [2.1, 1.4, 1.4], timber, [0, .88, 0]);
  for (let i = 0; i < 8; i++) box(group, [2.13, .018, .018], trim, [0, .3 + i * .16, .71]);
  box(group, [.46, 1.02, .035], cloth(0x464e3c), [-.48, .68, .73]);
  box(group, [.52, .47, .04], trim, [.48, 1, .73]);
  box(group, [.42, .35, .045], new THREE.MeshBasicMaterial({color:0xffd45a}), [.48, 1, .76]);
  for (const sign of [-1, 1]) {
    const roof = box(group, [1.43, .07, 1.8], cloth(0x276065), [sign * .58, 1.74, 0]); roof.rotation.z = -sign * .38;
  }
  packPanels(group);
}

// Round the edges of a subdivided box while retaining wide, flat enamel panels.
function shell(parent, size, radius, material, at) {
  const segments = radius > .15 ? 9 : 5;
  const g = new THREE.BoxGeometry(2, 2, 2, segments, segments, segments);
  const p = g.attributes.position, n = g.attributes.normal;
  const limit = new THREE.Vector3(...size).multiplyScalar(.5).addScalar(-radius);
  const v = new THREE.Vector3(), core = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    core.set(Math.sign(v.x), Math.sign(v.y), Math.sign(v.z));
    v.addScaledVector(core, -1 / segments).normalize();
    core.multiply(limit);
    n.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(radius).add(core);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return mesh(parent, g, material, at);
}

function limb(parent, x, y, length, paint, graphite, ivory, leg = false) {
  const joint = new THREE.Group(); joint.position.set(x, y, 0); parent.add(joint);
  const bend = new THREE.Group(); bend.position.y = -length; joint.add(bend);
  const w = leg ? .205 : .17;
  for (const part of [joint, bend]) {
    sphere(part, w * .53, graphite, [0, 0, 0], 12);
    shell(part, [w, length * .77, w], w * .35, part === joint && leg ? ivory : paint, [0, -length * .51, 0]);
  }
  const tip = new THREE.Group(); tip.position.y = -length; bend.add(tip);
  if (leg) shell(tip, [.28, .18, .39], .08, graphite, [0, 0, .065]);
  else shell(tip, [.18, .2, .19], .085, graphite, [0, 0, .02]);
  if (leg) shell(tip, [.275, .14, .32], .065, paint, [0, .055, .095]);
  else sphere(bend, .054, ivory, [-Math.sign(x) * .068, -length, .08], 10);
  packPanels(joint); packPanels(bend); packPanels(tip);
  return { joint, bend, tip };
}

export function createSurvivor(parent, player) {
  const root = new THREE.Group(); parent.add(root);
  const shade = contact(parent, 0, 0, 1.46, 1.01, .65);
  const hipHeight = .79, hips = new THREE.Group(); hips.position.y = hipHeight; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const seat = Math.max(0, Number(player.seatNo || 1) - 1);
  const enamel = color => cloth(color, { roughness: .32, metalness: .16 });
  const paint = enamel(PALETTE[seat % PALETTE.length]), graphite = enamel(0x192b40);
  const ivory = enamel(0xfff4d6), glass = cloth(0x07172c, { roughness: .19, metalness: .32 });
  const led = new THREE.MeshBasicMaterial({ color: 0x64fff6, toneMapped: false });
  shell(hips, [.46, .21, .345], .095, graphite, [0, .02, 0]);
  shell(torso, [.57, .5, .425], .14, paint, [0, .315, 0]);
  shell(torso, [.37, .2, .08], .039, graphite, [0, .34, .196]);
  for (let i = -1; i <= 1; i++) box(torso, [.055, .075, .012], led, [i * .085, .34, .239]);
  shell(torso, [.5, .46, .26], .1, enamel(0x13626a), [0, .27, -.275]);
  shell(torso, [.4, .15, .09], .044, ivory, [0, .36, -.39]);
  const head = new THREE.Group(); head.position.y = .91; torso.add(head);
  shell(head, [.91, .71, .735], .275, paint, [0, 0, 0]);
  shell(head, [.82, .553, .325], .157, graphite, [0, -.015, .232]);
  shell(head, [.765, .501, .277], .136, glass, [0, -.015, .265]);
  const eyes = [-1, 1].map(sign => {
    const ear = mesh(head, new THREE.CylinderGeometry(.156, .156, .115, 24), graphite, [sign * .45, 0, 0]);
    ear.rotation.z = Math.PI / 2;
    mesh(head, new THREE.TorusGeometry(.106, .016, 6, 24), led, [sign * .51, 0, 0]).rotation.y = Math.PI / 2;
    return capsule(head, .039, .148, led, [sign * .148, .015, .405]);
  });
  const smile = mesh(head, new THREE.TorusGeometry(.066, .012, 6, 16, 2.04), led, [0, -.057, .404]);
  if (seat % 2 === 0) {
    capsule(head, .019, .196, graphite, [-.226, .39, 0]).rotation.z = .27;
    sphere(head, .057, led, [-.25, .49, 0]);
  } else {
    for (const sign of [-1, 1]) shell(head, [.12, .19, .13], .05, graphite, [sign * .245, .34, -.025]).rotation.z = -sign * .42;
  }
  const arms = [-1, 1].map(sign => limb(torso, sign * .363, .425, .305, paint, graphite, ivory));
  const legs = [-1, 1].map(sign => limb(hips, sign * .151, 0, .35, paint, graphite, ivory, true));
  packPanels(head); packPanels(torso);
  const equipment = new THREE.Group(); torso.add(equipment);
  box(equipment, [.08, .1, .48], cloth(0x344239, { metalness: .15 }), [.29, .27, .17]);
  box(equipment, [.04, .05, .25], cloth(0x28372e), [.29, .28, .48]);
  equipment.visible = Boolean(player.armed || player.weaponName);
  return { root, hips, torso, head, arms, legs, equipment, hipHeight, player, eyes, smile, led, shade };
}

function expression(actor, tired, time, still, alert = false) {
  const blink = !still && (time + actor.player.seatNo * .72) % 4 < .13;
  actor.eyes.forEach((eye, i) => {
    eye.scale.y = blink ? .09 : tired ? .57 : alert ? .7 : 1;
    eye.rotation.z = (i ? -1 : 1) * (tired ? .95 : alert ? -.55 : 0);
  });
  actor.smile.rotation.z = tired ? .55 : 3.69;
  actor.smile.scale.y = alert ? .24 : 1;
  actor.smile.position.y = tired ? -.155 : -.055;
  actor.led.color.set(tired ? 0xffbb48 : 0x64fff6);
}

export function resetPose(actor, time = 0, still = true) {
  expression(actor, actor.player.status === 'DOWNED', time, still);
  if (actor.player.status === 'ELIMINATED') actor.led.color.set(0x455461);
  actor.hips.position.y = actor.hipHeight; actor.torso.rotation.set(0, 0, 0); actor.head.rotation.set(0, 0, 0);
  actor.root.rotation.z = 0;
  actor.arms.forEach((arm, i) => { arm.joint.rotation.set(0, 0, (i ? 1 : -1) * .075); arm.bend.rotation.set(-.12, 0, 0); });
  actor.legs.forEach(leg => { leg.joint.rotation.set(0, 0, 0); leg.bend.rotation.set(0, 0, 0); leg.tip.rotation.x = 0; });
}

export function crouch(actor, amount, time = 0, reach = false) {
  const knee = amount * .98;
  actor.hips.position.y -= .7 * (1 - Math.cos(knee)); actor.torso.rotation.x = amount * .36;
  actor.head.rotation.x = -amount * .13;
  actor.legs.forEach(leg => { leg.joint.rotation.x = -knee; leg.bend.rotation.x = 2*knee; leg.tip.rotation.x = -knee; });
  actor.arms.forEach((arm, i) => {
    arm.joint.rotation.x = -amount * (reach ? .95 : .35); arm.bend.rotation.x = -amount * .5 - .15;
    if (reach) arm.bend.rotation.x += Math.sin(time * 2.4 + i) * .035 * amount;
  });
}

export function makeForest(scene, players, { battle = false, lowPower = false } = {}) {
  const root = new THREE.Group(); scene.add(root); const foliage = [], random = seeded();
  const texture = terrainTexture();
  const ground = mesh(root, new THREE.PlaneGeometry(70, 70, 1, 1), cloth(0xffffff, { map: texture }), [0, -.015, 0]); ground.rotation.x = -Math.PI / 2;
  ground.castShadow = false;
  // Distant hills close the horizon behind the playable forest.
  const farRandom = seeded(4);
  for (let i = 0; i < 28; i++) {
    const angle = Math.PI * 2 * i / 28;
    const hill = sphere(root, 1, cloth([0x578864,0x6d9961,0x49827a][i%3]), [Math.cos(angle)*18,-.4,Math.sin(angle)*18],12);
    hill.scale.set(4+farRandom()*2,1.8+farRandom()*3,4+farRandom()*2);
  }
  if (battle) {
    // Back row hides the horizon when the spectator zooms out.
    for (let i = 0; i < 17; i++) {
      pine(root, i * 1.8 - 14, -12 - farRandom()*1.8, 1 + .95*farRandom(), farRandom, foliage);
    }
  }
  for (let i = 0; i < (lowPower ? 24 : 34); i++) {
    const x = (i % 17 - 8) * 1.5, z = -6 - Math.floor(i / 17) * 3 - random() * 2;
    if (battle && x > 5 && x < 8 && z > -8.5) continue;
    (i % 5 ? pine : birch)(root, x, z, 1.05 + random() * .4, random, foliage);
  }
  [[-9,-2],[-9,1],[9,-1],[10,3],[9,5]].forEach(([x,z],i) => (i % 2 ? pine : birch)(root, x, z, 1.2, random, foliage));
  if (!battle) tent(root, -1.65, -2.52, .21);
  tent(root, -7.95, 3.85, .65);
  crate(root, -2.61, -1.23, .85); crate(root, -1.88, -1.06, .65);
  crate(root, 7.6, -5.8); crate(root, 8.4, -5.4, .75);
  if (battle) {
    // Keep all five player clearings unobstructed, with landmarks behind them.
    tent(root, -7.4, -5.8, -.4); crate(root, -4.2, -6, .7);
    cabin(root, -.6, -2.8, .9); cabin(root, 6.7, -6.7, .9);
    const concrete = cloth(0x748395);
    crate(root, 5.28, -6.4, .76);
    for (let row = 0; row < 3; row++) {
      for (let block = 0; block < 4 - row; block++) {
        box(root,[.62,.27,.28],concrete,[7.01 - .65*block - .22*row,.14 + .29*row,6.37]);
      }
      for (let block = 0; block < 3 - row; block++) {
        box(root,[.28,.27,.62],concrete,[8.1,.14 + .29*row,6.28 - .65*block]);
      }
    }
    crate(root, 4.3, 6.1, .7); crate(root, -7.6, 5.8, .8);
  }
  if (!battle) [[-3.6,-2],[-.84,-5.2],[1.83,-5.2],[5.15,-5.5],[-3.75,1.1],[6.9,.6]].forEach(([x,z]) => pine(root,x,z,.68+random()*.31,random,foliage));
  const rockGeometry = new THREE.DodecahedronGeometry(1, 1), rockMaterial = cloth(0x758788);
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, 44), dummy = new THREE.Object3D();
  for (let i = 0; i < 44; i++) {
    const angle = i * 2.4, radius = 4 + random() * 7;
    dummy.position.set(Math.sin(angle) * radius, .07, Math.cos(angle) * radius);
    dummy.scale.set(.2 + random() * .5, .12 + random() * .2, .2 + random() * .4);
    if (battle && Object.values(REGIONS).some(([x,z]) => Math.hypot(dummy.position.x-x,dummy.position.z-z) < 2)) {
      dummy.position.set(Math.sin(angle)*11.8,.07,Math.cos(angle)*11.8);
    }
    dummy.rotation.y = angle; dummy.updateMatrix(); rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.castShadow = rocks.receiveShadow = true; root.add(rocks);
  meadow(root, random);
  const glints = brook(root, random);
  packPanels(root);
  const actors = players.map(player => {
    const actor = createSurvivor(root, player);
    const [x, z] = (battle ? REGIONS : DEMO_MARKS)[player.region] || REGIONS.A;
    actor.root.position.set(x, 0, z); actor.shade.position.set(x,.009,z); actor.root.rotation.y = -.4;
    return actor;
  });
  const kit = new THREE.Group(); root.add(kit);
  const handle = new THREE.Group(); kit.add(handle);
  const grip = cloth(0x273339);
  shell(handle, [.34,.045,.052], .02, grip, [0,.22,-.04]);
  for (const side of [-1,1]) box(handle,[.035,.095,.044],grip,[side*.152,.174,-.04]);
  shell(kit, [.42, .26, .33], .06, cloth(0xff6314), [0, 0, 0]);
  shell(kit,[.446,.064,.359],.028,cloth(0x24424a),[0,.024,0]);
  shell(kit,[.165,.072,.04],.019,cloth(0xffce57),[0,.03,.186]);
  const cross = new THREE.MeshBasicMaterial({color:0xe3ffff}); box(kit, [.21, .014, .03], cross, [0, .136, 0]); box(kit, [.03, .014, .21], cross, [0, .136, 0]); kit.visible = false;
  const ring = mesh(root, new THREE.RingGeometry(.68, .71, 64), new THREE.MeshBasicMaterial({ color: 0x29fff3, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), [1.15, .018, 0]); ring.rotation.x = -Math.PI / 2;
  return { root, actors, foliage, kit, handle, ring, glints };
}

export function swayForest(world, time) {
  world.foliage.forEach(({ tree, phase }) => { tree.rotation.z = Math.sin(time * .65 + phase) * .006; });
  world.glints.position.z = .12 * Math.sin(time * 1.3);
  world.glints.position.x = .045 * Math.cos(time * 1.3);
}

export function poseForest(world, chapter, seconds, reducedMotion = false) {
  const primary = world.actors[0], target = world.actors[1]; if (!primary || !target) return;
  const t = clamp(seconds, 0, 20), actionTime = reducedMotion ? (t < 6 ? 0 : t < 13 ? 10 : 19) : t;
  world.actors.forEach((actor, i) => {
    resetPose(actor, actionTime, reducedMotion); actor.root.position.y = 0;
    if (!reducedMotion) { actor.torso.rotation.z = Math.sin(actionTime * 1.5 + i) * .006; actor.head.rotation.y = Math.sin(actionTime * .6 + i) * .07; }
  });
  const move = blend(.6, 5, actionTime);
  primary.root.position.set(THREE.MathUtils.lerp(-2.6, -.14, move), 0, -.17);
  primary.root.rotation.y = THREE.MathUtils.lerp(Math.PI / 2, .93, blend(4.1, 5.3, actionTime));
  const recover = chapter === 2 ? 1 : chapter === 0 ? blend(13.2, 16.8, actionTime) : 0;
  const seated = 1 - recover;
  target.root.position.set(1.32, 0, .14); target.root.rotation.set(0, -1.02, 0);
  target.hips.position.y -= seated * .585;
  target.torso.rotation.x = -.28 * seated;
  target.head.rotation.x = .23 * seated;
  target.legs.forEach((leg,i) => {
    // Fold the knees under the body before rising, keeping the soles on the ground.
    const bend = (.31 + i * .26) * seated + Math.sin(seated * Math.PI) * .52;
    const tilt = Math.acos(clamp((target.hips.position.y - .09) / (.7 * Math.cos(bend)), 0, 1));
    leg.joint.rotation.x = -tilt - bend;
    leg.bend.rotation.x = 2 * bend;
    leg.tip.rotation.x = (tilt - bend) * (1 - .85 * seated);
  });
  const work = blend(5, 7.4, actionTime) * (1 - blend(13.4, 16, actionTime));
  for (const actor of [primary,target]) {
    actor.shade.position.set(actor.root.position.x,.009,actor.root.position.z);
  }
  const reach = chapter === 0 ? blend(5,7.4,actionTime) * (1-blend(15,16.75,actionTime)) : chapter === 2 ? work : 0;
  primary.head.rotation.y = -.25 * move;
  target.head.rotation.y = .075;
  expression(target, seated > .35, actionTime, reducedMotion);
  if (actionTime > .6 && actionTime < 5 && !reducedMotion) {
    const stride = Math.sin(actionTime * 9) * Math.sin(move * Math.PI) * .48;
    primary.legs.forEach((leg, i) => { const angle = stride * (i ? 1 : -1); leg.joint.rotation.x = angle; leg.bend.rotation.x = Math.max(0, -angle) * .9; });
    primary.arms.forEach((arm, i) => { arm.joint.rotation.x = stride * (i ? -1 : 1) * .65; });
    primary.hips.position.y += Math.abs(Math.sin(stride)) * .06;
  }
  crouch(primary, work * (chapter === 2 ? .32 : 1), actionTime, false);
  primary.head.rotation.x = -.13 * work;
  primary.arms[1].joint.rotation.x -= (1.17 + .24 * recover) * reach;
  primary.arms[1].bend.rotation.x += .18 * reach;
  target.arms[0].joint.rotation.x = -1.53 * reach;
  target.arms[0].bend.rotation.x = -.48 * reach;
  target.arms[1].joint.rotation.x = .55 * seated;
  target.arms[0].joint.rotation.x += .36 * reach * recover;
  world.kit.visible = chapter !== 1 && work > .12;
  world.handle.visible = chapter === 2;
  world.kit.scale.setScalar(blend(.12,.66,work));
  world.ring.material.opacity = chapter === 0 ? work * .67 : 0;
  world.ring.position.set(1.32, .022, .14);
  if (chapter === 1) {
    expression(primary, false, actionTime, reducedMotion, true);
    primary.arms.forEach(arm => { arm.joint.rotation.x = -.65 * work; arm.bend.rotation.x = -.94 * work; });
    primary.torso.rotation.y = -.57 * work;
  } else if (chapter === 2) {
    // Open the grippers around the parcel instead of passing through it.
    primary.arms[1].joint.rotation.x += .32 * reach;
    primary.arms[1].bend.rotation.x -= 1.13 * reach;
    target.arms[0].joint.rotation.x += .28 * reach;
    target.arms[0].bend.rotation.x -= 1.11 * reach;
    const from = primary.arms[1].tip.getWorldPosition(new THREE.Vector3());
    const to = target.arms[0].tip.getWorldPosition(new THREE.Vector3());
    // Keep the handle in the gripping hand as the arms lower.
    world.kit.position.lerpVectors(from,to,blend(7,14,actionTime));
    world.kit.position.y -= .214 * world.kit.scale.y;
    world.kit.position.z += .05;
  } else world.kit.position.set(-.57, .14, .46);
  if (!reducedMotion) swayForest(world, actionTime);
}
