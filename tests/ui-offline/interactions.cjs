const { chromium } = require(process.env.ETHRA_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('fs'),
  http = require('http'),
  assert = require('assert/strict');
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
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  await ctx.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const results = [];
  async function check(name, fn) {
    try {
      await fn();
      results.push({ name, passed: true });
      console.log('PASS', name);
    } catch (e) {
      results.push({ name, passed: false, error: e.message });
      console.log('FAIL', name, e.message.slice(0, 300));
    }
  }
  async function goto(url) {
    await page.goto(base + url);
    await page.waitForTimeout(300);
  }
  await goto('/faturamento');
  await check('faturamento abre sem formulário nem conferência técnica automática', async () => {
    assert.equal(await page.locator('main form').count(), 0);
    assert.equal(await page.locator('[role=dialog]').count(), 0);
    assert.equal(
      await page.evaluate(() => globalThis.__uxCalls.includes('billingGateway:preflight')),
      false,
    );
  });
  await check('lançamento exige ação explícita; foco permanece dentro do diálogo', async () => {
    await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
    await page.getByRole('dialog', { name: 'Novo lançamento de faturamento' }).waitFor();
    assert.equal(
      await page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))),
      true,
    );
    for (let i = 0; i < 30; i++) await page.keyboard.press('Tab');
    assert.equal(
      await page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))),
      true,
    );
  });
  await check('Escape fecha tarefa sem edição e devolve foco ao botão', async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(
      await page.evaluate(() => document.activeElement.textContent.trim()),
      'Novo lançamento',
    );
  });
  await check('edição gera confirmação de saída; cancelar mantém o rascunho', async () => {
    await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
    await page.getByPlaceholder('Nome ou prontuário').fill('RASCUNHO FICTÍCIO');
    page.once('dialog', (d) => d.dismiss());
    await page.keyboard.press('Escape');
    assert.equal(
      await page.getByPlaceholder('Nome ou prontuário').inputValue(),
      'RASCUNHO FICTÍCIO',
    );
    assert.equal(await page.getByRole('dialog').count(), 1);
  });
  await check('confirmação de descarte fecha somente a tarefa', async () => {
    page.once('dialog', (d) => d.accept());
    await page
      .getByRole('button', { name: 'Fechar: Novo lançamento de faturamento', exact: true })
      .click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
  });
  await check('paginação mantém acesso a todos os lançamentos carregados', async () => {
    const nav = page.getByRole('navigation', { name: 'Paginação de lançamentos carregados' });
    await nav.getByRole('button', { name: 'Próxima' }).click();
    assert.match(await nav.textContent(), /11–20 de 28/);
    await nav.getByRole('button', { name: 'Anterior' }).click();
  });
  await check('detalhes e correção não alongam a listagem inicial', async () => {
    await page
      .getByRole('button', { name: /Ver lançamento/ })
      .first()
      .click();
    await page.getByRole('dialog', { name: 'Conferir lançamento' }).waitFor();
    assert.equal(
      await page
        .getByRole('dialog')
        .getByText('Corrigir dados do lançamento', { exact: true })
        .count(),
      1,
    );
    await page.keyboard.press('Escape');
  });
  await check('abas acessíveis por teclado e carga da conferência sob demanda', async () => {
    const production = page.getByRole('tab', { name: /Produção/ });
    await production.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(
      () => document.activeElement?.textContent.includes('Conferência'),
      null,
      { timeout: 1500 },
    );
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Conferência/);
    await page.keyboard.press('Enter');
    await page.getByText('O que falta para o piloto?', { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => globalThis.__uxCalls.includes('billingGateway:preflight')),
      true,
    );
    await page.getByRole('tab', { name: /Produção/ }).click();
  });
  await check('atalho de busca de tela não consulta dados pessoais', async () => {
    const before = await page.evaluate(() => globalThis.__uxCalls.length);
    await page.keyboard.press('Control+k');
    await page.getByRole('dialog', { name: 'Ir para uma tela' }).waitFor();
    await page.getByRole('textbox', { name: 'Nome da tela' }).fill('profissionais');
    assert.equal(await page.getByRole('dialog').getByRole('link').count(), 1);
    assert.equal(await page.evaluate(() => globalThis.__uxCalls.length), before);
    await page.keyboard.press('Escape');
  });
  await goto('/contratos/vigentes/contract-1');
  await check('contrato exibe resumo sem formulários e alterna pagamentos/aditivos', async () => {
    assert.equal(await page.locator('main form').count(), 0);
    await page.getByRole('tab', { name: /Pagamentos/ }).click();
    await page.getByRole('button', { name: 'Nova competência', exact: true }).click();
    await page.getByRole('dialog', { name: 'Registrar competência e pagamento' }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: /Aditivos/ }).click();
    await page.getByRole('button', { name: 'Novo termo aditivo', exact: true }).waitFor();
  });
  await goto('/prontuario');
  await check('prontuário mantém paciente, atendimento e alergias em todas as áreas', async () => {
    await page.getByPlaceholder('Nome, prontuário, CPF ou CNS').fill('FICTÍCIO');
    await page.getByPlaceholder('Nome, prontuário, CPF ou CNS').press('Enter');
    await page.getByRole('button', { name: /Paciente FICTÍCIO/ }).click();
    await page.getByRole('tab', { name: /Histórico/ }).waitFor();
    for (const tab of ['Atendimentos', 'Registrar', 'Histórico']) {
      await page.getByRole('tab', { name: new RegExp(tab) }).click();
      assert.equal(
        await page.getByRole('heading', { name: 'Paciente FICTÍCIO de revisão UX' }).isVisible(),
        true,
      );
      assert.equal(await page.getByText(/^Alergias:/).isVisible(), true);
    }
  });
  await check('rascunho clínico permanece ao consultar outra aba', async () => {
    await page.getByRole('tab', { name: /^Registrar/ }).click();
    await page
      .locator('[role=tabpanel]:visible textarea')
      .first()
      .fill('Rascunho clínico fictício para revisão da interface.');
    await page.getByRole('tab', { name: /Histórico/ }).click();
    await page.getByRole('tab', { name: /^Registrar/ }).click();
    assert.match(
      await page.locator('[role=tabpanel]:visible textarea').first().inputValue(),
      /Rascunho clínico/,
    );
  });
  await goto('/regulacao');
  await check('regulação exibe fila; nova solicitação abre em tarefa', async () => {
    assert.equal(await page.locator('main form').count(), 0);
    await page.getByRole('button', { name: 'Nova solicitação', exact: true }).click();
    await page.getByRole('dialog', { name: 'Nova solicitação regulatória' }).waitFor();
    await page.keyboard.press('Escape');
  });
  await goto('/governanca');
  await check('governança não apresenta formulários antes de solicitar cadastro', async () => {
    assert.equal(await page.locator('main form').count(), 0);
    await page.getByRole('button', { name: 'Cadastrar parceria', exact: true }).click();
    await page.getByRole('dialog', { name: 'Cadastrar parceria' }).waitFor();
    await page.keyboard.press('Escape');
  });
  await goto('/lgpd');
  await check('privacidade mantém cadastro de incidentes sob demanda', async () => {
    await page.getByRole('button', { name: 'Incidentes', exact: true }).click();
    assert.equal(await page.locator('main form').count(), 0);
    await page.getByRole('button', { name: 'Registrar incidente', exact: true }).click();
    await page.getByRole('dialog', { name: 'Registrar incidente' }).waitFor();
    await page.keyboard.press('Escape');
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await goto('/faturamento');
  await check('menu móvel é modal; Escape devolve foco', async () => {
    await page.getByRole('button', { name: 'Abrir menu', exact: true }).click();
    await page.getByRole('dialog', { name: 'Menu principal' }).waitFor();
    for (let i = 0; i < 18; i++) await page.keyboard.press('Tab');
    assert.equal(
      await page.evaluate(() => Boolean(document.activeElement?.closest('[role=dialog]'))),
      true,
    );
    await page.keyboard.press('Escape');
    await page.getByRole('dialog', { name: 'Menu principal' }).waitFor({ state: 'hidden' });
    // Focus restoration runs after the controlled dialog closes; retain the
    // assertion but wait for that browser lifecycle instead of racing it.
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === 'Abrir menu',
      null,
      { timeout: 1500 },
    );
    assert.equal(
      await page.evaluate(() => document.activeElement.getAttribute('aria-label')),
      'Abrir menu',
    );
  });
  await check('painel de lançamento cabe no celular sem rolagem horizontal', async () => {
    await page.getByRole('button', { name: 'Novo lançamento', exact: true }).click();
    const box = await page.getByRole('dialog').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 391);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    await page.keyboard.press('Escape');
  });
  await check('nenhuma escrita nem erro de execução no cenário isolado', async () => {
    assert.equal(await page.evaluate(() => globalThis.__uxWrites || 0), 0);
    assert.deepEqual(errors, []);
  });
  await page.screenshot({ path: process.env.ETHRA_UX_OUTPUT + '/billing-mobile-final.png' });
  fs.writeFileSync(
    process.env.ETHRA_UX_OUTPUT + '/interactions.json',
    JSON.stringify(results, null, 2),
  );
  await browser.close();
  server.close();
  if (results.some((r) => !r.passed)) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
