const { webkit, devices } = require('@playwright/test');
const url = 'http://localhost:4399/';
const phone = devices['iPhone 15'];
(async () => {
  for (const [label, use, css, headless = true] of [
    ['dpr3', phone],
    ['dpr3 headed', phone, '', false],
    ['dpr1', { ...phone, deviceScaleFactor: 1 }],
    ['dpr3 no textures/shadows', phone, '*,*::before,*::after{background-image:none!important;box-shadow:none!important;filter:none!important;mix-blend-mode:normal!important}'],
    ['dpr1 reduced motion off, desktop', devices['Desktop Safari']],
  ]) {
    try {
      const browser = await webkit.launch({ headless });
      const page = await (await browser.newContext(use)).newPage();
      await page.goto(url);
      if (css) await page.addStyleTag({ content: css });
      await page.waitForTimeout(8000);
      const rate = () => page.evaluate(() => new Promise((done) => {
        let n = 0;
        const tick = () => { n++; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
        setTimeout(() => done(n / 3), 3000);
      }));
      console.log(label, 'idle fps', await rate());
      const start = Date.now();
      await page.getByRole('navigation', { name: 'Pages' }).getByRole('link', { name: 'Experience' }).click();
      const done = await page.waitForFunction(() => location.pathname === '/experience/' && !document.querySelector('.curl'), null, { timeout: 60000 }).then(() => true, () => false);
      console.log(label, 'turn', done, Date.now() - start, 'ms');
      await browser.close();
    } catch (error) {
      console.log(label, 'ERROR', error.message.split('\n')[0]);
    }
  }
})();
