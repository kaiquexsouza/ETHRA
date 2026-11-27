const { chromium } = require(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs');
const http = require('http');
(async () => {
  const root = process.env.ETHRA_UX_SITE;
  const server = http.createServer((req, res) => {
    let f = req.url.split('?')[0];
    f = ['/ui.js', '/ui.css'].includes(f) ? f : '/index.html';
    res.setHeader(
      'Content-Type',
      f.endsWith('.js') ? 'application/javascript' : f.endsWith('.css') ? 'text/css' : 'text/html',
    );
    res.end(fs.readFileSync(root + f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  const results = [];
  for (const width of [1440, 390]) {
    const ctx = await browser.newContext({
      viewport: { width, height: width === 390 ? 844 : 900 },
      reducedMotion: 'reduce',
    });
    await ctx.route('**/*', (route) =>
      route.request().url().startsWith(base) ? route.continue() : route.abort(),
    );
    for (const route of [
      '/dashboard',
      '/faturamento',
      '/prontuario',
      '/regulacao',
      '/compras',
      '/protocolos',
      '/protocolos/process-1',
      '/contratos/vigentes',
      '/contratos/financeiro',
      '/contratos/vigentes/contract-1',
      '/fornecedores',
      '/almoxarifado',
      '/governanca',
      '/lgpd',
      '/admin/procedimentos',
      '/admin',
    ]) {
      const page = await ctx.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(base + route);
      await page.waitForTimeout(500);
      const metrics = await page.evaluate(() => ({
        title: document.querySelector('h1')?.textContent,
        overflow: document.documentElement.scrollWidth - innerWidth,
        height: document.documentElement.scrollHeight,
        inputs: [...document.querySelectorAll('input,textarea,select')].filter(
          (e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0,
        ).length,
        dialogs: [...document.querySelectorAll('[role=dialog]')].filter(
          (e) => e.getBoundingClientRect().width > 0,
        ).length,
        forms: [...document.querySelectorAll('form')].filter(
          (e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0,
        ).length,
        rows: document.querySelectorAll('tbody tr').length,
        writes: globalThis.__uxWrites || 0,
      }));
      results.push({ width, route, ...metrics, errors });
      if (['/faturamento', '/admin/procedimentos'].includes(route))
        await page.screenshot({
          path: `${process.env.ETHRA_UX_OUTPUT}/${route.split('/').pop()}-${width}.png`,
          fullPage: false,
        });
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  server.close();
  fs.writeFileSync(
    process.env.ETHRA_UX_OUTPUT + '/inspection.json',
    JSON.stringify(results, null, 2),
  );
  console.log(
    `UI: ${results.length} configurações; ${results.filter((r) => r.overflow > 0).length} com transbordamento; ${results.filter((r) => r.errors.length).length} com erro JS.`,
  );
  if (results.some((r) => r.overflow > 0 || r.errors.length)) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
