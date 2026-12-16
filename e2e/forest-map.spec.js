const { test, expect } = require('@playwright/test');

test('微缩营地可在两种画质下加载五区地标并保持相同坐标', async ({ page }) => {
  await page.goto('/demo.html');
  const profiles = await page.evaluate(async () => {
    const THREE = await import('/vendor/three.module.min.js');
    const { makeForest, SURVIVAL_REGIONS, swayForest } = await import('/survival-world.js');
    return [false, true].map(lowPower => {
      const regions = Object.keys(SURVIVAL_REGIONS);
      const players = regions.map((region, i) => ({ region, seatNo: i + 1 }));
      const world = makeForest(new THREE.Scene(), players, { battle: true, lowPower });
      swayForest(world, 1);
      return {
        positions: world.actors.map(actor => actor.root.position.toArray()),
        trees: world.foliage.length,
        water: world.glints.position.z
      };
    });
  });
  expect(profiles[0].positions).toHaveLength(5);
  expect(profiles[0].positions).toEqual(profiles[1].positions);
  expect(profiles[0].trees).toBeGreaterThan(profiles[1].trees);
  expect(profiles[1].water).toBeGreaterThan(0);
});
