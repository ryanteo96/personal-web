const { webkit, chromium, devices } = require('@playwright/test');
const url = 'http://localhost:4399/';
(async () => {
  for (const [label, type, headless, css] of [
    ['webkit headless', webkit, true],
    ['webkit headed', webkit, false],
    ['webkit curl hidden', webkit, true, '.curl{display:none}'],
    ['chromium', chromium, true],
  ]) {
    const browser = await type.launch({ headless });
    const page = await (await browser.newContext(devices['iPhone 15'])).newPage();
    await page.goto(url);
    const frames = () => page.evaluate(() => {
      const g = window.gaps.slice(1).sort((a, b) => a - b);
      return { frames: g.length, median: g[g.length >> 1], max: g.at(-1) };
    });
    const watch = () => page.evaluate(() => {
      const gaps = (window.gaps = []);
      const run = (window.run = (window.run || 0) + 1);
      let last = performance.now();
      const tick = () => { const t = performance.now(); gaps.push(Math.round(t - last)); last = t; if (run === window.run) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await watch();
    await page.waitForTimeout(3000);
    console.log(label, 'idle 3s', await frames());
    if (css) await page.addStyleTag({ content: css });
    await watch();
    const start = Date.now();
    await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Experience' }).click();
    const done = await page.waitForURL('**/experience/', { timeout: 60000 }).then(() => true, () => false);
    console.log(label, 'turn', { done, ms: Date.now() - start }, await frames());
    await browser.close();
  }
})();
