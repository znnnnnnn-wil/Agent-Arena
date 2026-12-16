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
const PALETTE = [0x697d65, 0x9b805e, 0x687b80, 0x867c65, 0x5b7166, 0x858c73, 0x817968, 0x6c767b];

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

function limb(parent, x, y, length, width, upperMaterial, lowerMaterial, handMaterial, leg = false) {
  const joint = new THREE.Group(); joint.position.set(x, y, 0); parent.add(joint);
  capsule(joint, width, length, upperMaterial, [0, -length / 2, 0]);
  const bend = new THREE.Group(); bend.position.y = -length; joint.add(bend);
  capsule(bend, width * .86, length * .95, lowerMaterial, [0, -length * .475, 0]);
  const end = capsule(bend, width * .85, width * 2.3, handMaterial, [0, -length * .98, leg ? .055 : .012]);
  if (leg) { end.rotation.x = Math.PI / 2; end.scale.set(1.2, 1.5, .75); }
  return { joint, bend, end };
}

export function createSurvivor(parent, player) {
  const root = new THREE.Group(); parent.add(root);
  const hipHeight = .94, hips = new THREE.Group(); hips.position.y = hipHeight; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const color = PALETTE[Math.max(0, Number(player.seatNo || 1) - 1) % PALETTE.length];
  const jacket = cloth(color), trousers = cloth(0x495342), boots = cloth(0x3e453b), skin = cloth(0xd5b69a, { roughness: .8 });
  const chest = capsule(torso, .207, .58, jacket, [0, .3, 0]); chest.scale.set(1.2, 1, .75);
  box(hips, [.38, .14, .25], trousers, [0, 0, 0]);
  const head = new THREE.Group(); head.position.y = .85; torso.add(head);
  const skull = sphere(head, .175, skin, [0, 0, 0], 22); skull.scale.set(.87, 1.13, .85);
  const hair = sphere(head, .178, cloth(0x514b3c), [0, .07, -.03]); hair.scale.set(.88, .58, .95);
  const capMaterial = cloth(Number(player.seatNo) % 2 ? 0x6f7e62 : 0x9a8c71);
  mesh(head, new THREE.SphereGeometry(.185, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), capMaterial, [0, .03, 0]);
  box(head, [.29, .028, .14], capMaterial, [0, .052, .15]);
  for (const sign of [-1, 1]) {
    sphere(head, .011, cloth(0x343d35), [sign * .059, .007, .143], 8);
    sphere(head, .032, skin, [sign * .152, -.005, 0], 10);
  }
  const nose = sphere(head, .025, skin, [0, -.022, .162], 10); nose.scale.y = .75;
  const arms = [-1, 1].map(sign => limb(torso, sign * .255, .53, .3, .071, jacket, jacket, skin));
  const legs = [-1, 1].map(sign => limb(hips, sign * .12, 0, .43, .084, trousers, trousers, boots, true));
  arms.forEach((arm, index) => {
    capsule(arm.joint, .075, .13, jacket, [0, -.04, 0]);
    box(torso, [.043, .42, .025], cloth(0x46513f), [(index ? 1 : -1) * .15, .32, .16]);
  });
  box(torso, [.34, .41, .17], cloth(0x657357), [0, .32, -.21]);
  box(torso, [.22, .14, .06], cloth(0x56654b), [0, .22, -.31]);
  for (const x of [-.11, .11]) box(torso, [.11, .12, .025], cloth(color).clone(), [x, .23, .162]);
  box(torso, [.075, .11, .018], cloth(0xd6c9a7), [-.1, .43, .167]);
  const equipment = new THREE.Group(); torso.add(equipment);
  if (player.armed || player.weaponName) {
    box(equipment, [.08, .1, .48], cloth(0x344239, { metalness: .15 }), [.29, .27, .17]);
    box(equipment, [.04, .05, .25], cloth(0x28372e), [.29, .28, .48]);
  }
  return { root, hips, torso, head, arms, legs, hipHeight, player };
}

export function resetPose(actor) {
  actor.hips.position.y = actor.hipHeight; actor.torso.rotation.set(0, 0, 0); actor.head.rotation.set(0, 0, 0);
  actor.root.rotation.z = 0;
  actor.arms.forEach((arm, i) => { arm.joint.rotation.set(0, 0, (i ? 1 : -1) * .075); arm.bend.rotation.set(-.12, 0, 0); });
  actor.legs.forEach(leg => { leg.joint.rotation.set(0, 0, 0); leg.bend.rotation.set(.025, 0, 0); });
}

export function crouch(actor, amount, time = 0, reach = false) {
  actor.hips.position.y -= amount * .32; actor.torso.rotation.x = amount * .36;
  actor.head.rotation.x = -amount * .13;
  actor.legs.forEach(leg => { leg.joint.rotation.x = -amount * .76; leg.bend.rotation.x = amount * 1.42; });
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
    actor.root.position.set(x, 0, z); actor.root.rotation.y = -.4;
    return actor;
  });
  const kit = new THREE.Group(); root.add(kit);
  box(kit, [.28, .15, .2], cloth(0xdad1b8), [0, 0, 0]);
  const cross = cloth(0x709379); box(kit, [.12, .014, .03], cross, [0, .081, 0]); box(kit, [.03, .014, .12], cross, [0, .081, 0]); kit.visible = false;
  const ring = mesh(root, new THREE.RingGeometry(.68, .71, 64), new THREE.MeshBasicMaterial({ color: 0xa6bea1, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), [1.15, .018, 0]); ring.rotation.x = -Math.PI / 2;
  return { root, actors, foliage, kit, ring, glints };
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
    resetPose(actor); actor.root.position.y = 0;
    if (!reducedMotion) { actor.torso.rotation.z = Math.sin(actionTime * 1.5 + i) * .006; actor.head.rotation.y = Math.sin(actionTime * .6 + i) * .07; }
  });
  const move = blend(.6, 5, actionTime);
  primary.root.position.set(THREE.MathUtils.lerp(-2.6, 1.02, move), 0, -.86);
  primary.root.rotation.y = THREE.MathUtils.lerp(Math.PI / 2, 0, blend(4.1, 5.3, actionTime));
  target.root.position.set(.42, .13, .02); target.root.rotation.set(0, 0, -Math.PI / 2);
  if (actionTime > .6 && actionTime < 5 && !reducedMotion) {
    const stride = Math.sin(actionTime * 8.2) * Math.sin(move * Math.PI) * .52;
    primary.legs.forEach((leg, i) => { const angle = stride * (i ? 1 : -1); leg.joint.rotation.x = angle; leg.bend.rotation.x = Math.max(0, -angle) * .9; });
    primary.arms.forEach((arm, i) => { arm.joint.rotation.x = stride * (i ? -1 : 1) * .65; });
    primary.hips.position.y += Math.abs(Math.sin(actionTime * 8.2)) * .02;
  }
  const work = blend(6, 7.4, actionTime) * (1 - blend(13.4, 15.3, actionTime));
  world.kit.visible = false; world.ring.material.opacity = 0;
  if (chapter === 0) {
    crouch(primary, work, actionTime, true);
    const recover = blend(13.2, 16.8, actionTime), effort = Math.sin(recover * Math.PI);
    target.root.rotation.z = -Math.PI / 2 * (1 - recover); target.root.position.y = .13 * (1 - recover);
    target.root.rotation.y = -.65 * recover; target.hips.position.y -= effort * .32;
    target.torso.rotation.x = effort * .52;
    target.legs.forEach(leg => { leg.joint.rotation.x = -effort * .8; leg.bend.rotation.x = effort * 1.4; });
    target.arms.forEach(arm => { arm.joint.rotation.x = -effort * .7; arm.bend.rotation.x = -effort * .35; });
    world.kit.visible = actionTime > 6.5 && actionTime < 13.6;
    world.ring.material.opacity = work * .2;
  } else if (chapter === 1) {
    // Without a medkit the model guards. The downed target never stands up.
    primary.arms.forEach((arm, i) => { arm.joint.rotation.x = -blend(6, 8, actionTime) * .65; arm.bend.rotation.x = -blend(6, 8, actionTime) * (i ? 1.1 : .9); });
    primary.torso.rotation.y = -.22 * blend(6, 8, actionTime);
  } else {
    target.root.rotation.set(0, -.7, 0); target.root.position.set(.42, 0, .15);
    crouch(primary, work * .85, actionTime, false);
    const handover = blend(6, 8, actionTime) * (1 - blend(14, 16, actionTime));
    primary.arms[1].joint.rotation.x = -handover * 1.1; primary.arms[1].bend.rotation.x = -handover * .4;
    target.arms[0].joint.rotation.x = -handover * .8;
    world.kit.visible = actionTime > 7 && actionTime < 16;
    world.kit.position.set(1.1 - blend(12, 15, actionTime) * .55, .69, -.1);
  }
  if (chapter !== 2) world.kit.position.set(1.05, .24, -.18);
  if (!reducedMotion) swayForest(world, actionTime);
}
