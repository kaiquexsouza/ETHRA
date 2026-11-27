import assert from 'node:assert/strict';
import path from 'node:path';

export async function runThreeCorrectionsScenarios({ browser, origin, store, control, output }) {
  const reports = [];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    timezoneId: 'America/Sao_Paulo',
  });
  await context.route('**/*', (route) =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort(),
  );
  const page = await context.newPage(),
    errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const switchActor = async (mode) => {
    await page.evaluate(async (mode) => {
      await fetch('/__switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      await window.__refreshAuth();
    }, mode);
  };
  const unit = () => page.getByRole('combobox', { name: 'Selecionar unidade' });
  const chooseUnit = async (id) => {
    await unit().waitFor();
    await page.waitForFunction(
      () => !document.querySelector('[aria-label="Selecionar unidade"]')?.disabled,
    );
    await unit().selectOption(id);
  };
  const loadedWarehouse = async (code) => {
    await page.getByRole('heading', { name: 'Estoque / Almoxarifado', exact: true }).waitFor();
    await page.getByText(`Unidade ativa: ${code}`, { exact: true }).waitFor();
  };
  const screenshot = async (name) => {
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
      false,
      `Page overflow ${name}`,
    );
    await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
  };
  await page.goto(origin + '/almoxarifado');
  await loadedWarehouse('HMIAB');
  await page
    .getByRole('region', { name: 'Caixa de entrada — Almoxarifado' })
    .getByText('Nenhuma solicitação neste recorte da unidade selecionada no topo.')
    .waitFor();
  assert.equal(await page.getByText(/Você não possui acesso à unidade selecionada/).count(), 0);
  assert.equal(await page.getByRole('combobox', { name: 'Selecionar unidade' }).count(), 1);
  await screenshot('01-hmiab-administrador-sem-falso-bloqueio');
  reports.push('Administrador com organização textual carrega HMIAB e caixa setorial.');
  await chooseUnit('TEST-UNIT');
  await loadedWarehouse('CEMAB');
  control.delayUnit = 'OTHER-UNIT';
  await chooseUnit('OTHER-UNIT');
  await chooseUnit('TEST-UNIT');
  await loadedWarehouse('CEMAB');
  await page.waitForTimeout(800);
  await loadedWarehouse('CEMAB');
  assert.equal(await unit().inputValue(), 'TEST-UNIT');
  control.delayUnit = '';
  reports.push('Resposta atrasada da unidade anterior não substitui a seleção atual.');
  assert.equal(
    await unit().locator('option[value="*"]').count(),
    0,
    'O seletor global não deve oferecer o modo ambíguo de todas as unidades.',
  );
  await page.evaluate(() => {
    localStorage.setItem('ethra_unit', 'INVALID-ID');
    localStorage.setItem('ethra_unit_mode', 'single');
    window.dispatchEvent(new Event('ethra:unit'));
  });
  await page.waitForFunction(() => {
    const value = document.querySelector('[aria-label="Selecionar unidade"]')?.value;
    return value === 'TEST-UNIT' || value === 'OTHER-UNIT';
  });
  assert.equal(await page.getByText(/Você não possui acesso à unidade selecionada/).count(), 0);
  assert.notEqual(await unit().inputValue(), 'INVALID-ID');
  await chooseUnit('OTHER-UNIT');
  await loadedWarehouse('HMIAB');
  reports.push(
    'Seleção global usa sempre uma unidade concreta; preferência inválida é saneada sem falso bloqueio.',
  );
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Requisição', exact: true })
      .count(),
    0,
  );
  await page.goto(origin + '/requisicoes');
  await loadedWarehouse('HMIAB');
  await page.waitForURL(/\/almoxarifado\?tab=requests$/);
  await page.getByRole('button', { name: 'Visão geral', exact: true }).click();
  await page.waitForURL(/tab=overview/);
  await page.goBack();
  await page.waitForURL(/tab=requests/);
  await page.reload();
  await loadedWarehouse('HMIAB');
  await page.waitForURL(/tab=requests/);
  await page.getByRole('button', { name: 'Recebimentos', exact: true }).click();
  await page.waitForURL(/tab=receipts/);
  await page.getByRole('button', { name: 'Requisições', exact: true }).click();
  await page.waitForURL(/tab=requests/);
  reports.push(
    'Alias antigo, mudança de aba, recarga e histórico usam URL canônica sem aba presa.',
  );
  await page
    .getByRole('combobox', { name: 'Simular experiência de um perfil' })
    .selectOption('warehouse_assistant');
  await loadedWarehouse('HMIAB');
  assert.equal(await page.getByText(/Você não possui acesso à unidade selecionada/).count(), 0);
  await screenshot('02-hmiab-simulacao-almoxarifado');
  reports.push(
    'Simulação visual de Almoxarifado mantém unidade válida e permissões de apresentação.',
  );
  await switchActor('requester');
  await chooseUnit('TEST-UNIT');
  await page.getByRole('heading', { name: 'Minhas requisições', exact: true }).waitFor();
  await page.getByText('REQ-OWN', { exact: true }).waitFor();
  assert.equal(await page.getByText('REQ-OTHER', { exact: true }).count(), 0);
  assert.equal(await page.getByText('Valor em estoque', { exact: true }).count(), 0);
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Minhas requisições', exact: true })
      .count(),
    1,
  );
  assert.equal(
    await page
      .getByRole('navigation', { name: 'Navegação principal' })
      .getByRole('link', { name: 'Estoque / Almoxarifado', exact: true })
      .count(),
    0,
  );
  const forbidden = await page.evaluate(async () => {
    const r = await fetch('/__gateway/inventoryWorkspaceGateway', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'workspace', unitId: 'OTHER-UNIT' }),
    });
    return r.status;
  });
  assert.equal(forbidden, 403);
  await screenshot('03-solicitante-minhas-requisicoes');
  reports.push(
    'Solicitante tem uma entrada própria, sem dados/custos de estoque e sem API de outra unidade.',
  );
  await switchActor('doctor');
  await page.goto(origin + '/dashboard');
  await chooseUnit('TEST-UNIT');
  await page.getByRole('heading', { name: /Dr\. Júlio\./ }).waitFor();
  await page.getByRole('heading', { name: 'Seus pacientes e atendimentos' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Abrir episódio', exact: true }).count(), 2);
  assert.equal(await page.getByText('PRIVATE OTHER PATIENT', { exact: true }).count(), 0);
  const hrefs = await page
    .getByRole('link', { name: 'Abrir episódio', exact: true })
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  assert.ok(hrefs.some((h) => h.includes('visitId=TEST-VISIT')));
  assert.ok(hrefs.some((h) => h.includes('visitId=SECOND-VISIT')));
  await screenshot('04-home-medica-personalizada');
  reports.push(
    'Login médico identifica cadastro, mostra dois episódios do mesmo paciente e não inclui outro médico como seu.',
  );
  const callsBefore = control.counts.clinicalGateway;
  await page.waitForTimeout(1000);
  assert.equal(control.counts.clinicalGateway, callsBefore);
  control.failHome = true;
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: 'TEST ONLY falha controlada' }).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Abrir episódio', exact: true }).count(), 0);
  assert.equal(
    await page
      .getByText('Nenhum atendimento atribuído a você neste recorte.', { exact: true })
      .count(),
    0,
  );
  control.failHome = false;
  await page.getByRole('button', { name: 'Atualizar', exact: true }).click();
  await page.getByRole('link', { name: 'Abrir episódio', exact: true }).first().waitFor();
  reports.push('Falha de consulta não produz fila vazia e recuperação remove erro antigo.');
  await switchActor('admin');
  await chooseUnit('TEST-UNIT');
  await page
    .getByRole('combobox', { name: 'Simular experiência de um perfil' })
    .selectOption('physician');
  await page.getByText('Nenhuma identidade médica foi assumida', { exact: true }).waitFor();
  assert.equal(await page.getByRole('heading', { name: /Dr\. Júlio/ }).count(), 0);
  assert.equal(await page.getByRole('link', { name: 'Abrir episódio', exact: true }).count(), 0);
  await screenshot('05-previa-medica-sem-impersonacao');
  reports.push(
    'Prévia do Médico não atribui título nem pacientes de médico real ao administrador.',
  );
  await page.locator('header').getByRole('button', { name: 'Sair', exact: true }).click();
  await page.getByText('TEST ONLY sessão encerrada', { exact: true }).waitFor();
  const cleared = await page.evaluate(() => ({
    unit: localStorage.getItem('ethra_unit'),
    owner: localStorage.getItem('ethra_unit_owner'),
    queries: window.__queryClient.getQueryCache().getAll().length,
  }));
  assert.equal(cleared.unit, null);
  assert.equal(cleared.owner, null);
  assert.equal(cleared.queries, 0);
  reports.push('Logout limpa preferência de unidade e cache da sessão.');
  assert.equal(errors.length, 0, errors.join('\n'));
  await context.close();
  let responsive = 0;
  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ])
    for (const theme of ['light', 'dark'])
      for (const mode of ['admin', 'doctor']) {
        const c = await browser.newContext({ viewport, timezoneId: 'America/Sao_Paulo' });
        await c.route('**/*', (route) =>
          route.request().url().startsWith(origin) ? route.continue() : route.abort(),
        );
        const p = await c.newPage();
        const issues = [];
        p.on('pageerror', (error) => issues.push(error.message));
        await c.request.post(origin + '/__switch', { data: { mode } });
        await c.addInitScript(
          ({ mode, theme }) => {
            localStorage.setItem('theme', theme);
            localStorage.setItem('ethra_unit_owner', mode === 'admin' ? 'TEST-ADMIN' : 'TEST-USER');
            localStorage.setItem('ethra_unit', mode === 'admin' ? 'OTHER-UNIT' : 'TEST-UNIT');
            localStorage.setItem('ethra_unit_mode', 'single');
            sessionStorage.removeItem('ethra_admin_experience_persona');
          },
          { mode, theme },
        );
        await p.goto(origin + (mode === 'admin' ? '/almoxarifado' : '/dashboard'));
        if (mode === 'admin') await p.getByText('Unidade ativa: HMIAB', { exact: true }).waitFor();
        else await p.getByRole('heading', { name: /Dr\. Júlio\./ }).waitFor();
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
          `${mode} ${viewport.width} ${theme} overflow`,
        );
        assert.equal(issues.length, 0, issues.join('\n'));
        await p.screenshot({
          path: path.join(output, `${mode}-${viewport.width}-${theme}.png`),
          fullPage: true,
        });
        responsive++;
        await c.close();
      }
  const operationalWrites = store.writes.filter(
    (row) => !['CareOperationEvent', 'ClinicalAccessLog'].includes(row.entity),
  );
  assert.equal(operationalWrites.length, 0, 'Browsing never creates or moves operational records.');
  return {
    checks: reports,
    responsive_configurations: responsive,
    operational_writes: operationalWrites.length,
    real_data_touched: false,
    scope:
      'Actual UI and auth/permission code connected to real gateways with TEST ONLY data. Hosted institutional sessions not exercised.',
  };
}
