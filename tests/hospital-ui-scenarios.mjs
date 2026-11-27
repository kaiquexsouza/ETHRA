import assert from 'node:assert/strict';
import path from 'node:path';
import { patient, user } from './hospital-operations-fixture.mjs';

export async function runHospitalScenarios({ browser, origin, store, output }) {
  const report = [],
    errors = [];
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    timezoneId: 'America/Sao_Paulo',
  });
  await context.route('**/*', (route) =>
    route.request().url().startsWith(origin) ? route.continue() : route.abort(),
  );
  const page = await context.newPage();
  page.on('pageerror', (error) => errors.push(error.message));
  const go = async (route) => {
    await page.goto(origin + route);
    await page.waitForFunction(
      () =>
        !document.body.textContent.includes('Carregando registros') &&
        !document.body.textContent.includes('Carregando registros autorizados'),
    );
  };
  const open = async (name) => {
    await page.getByRole('button', { name, exact: true }).click();
    await page.getByRole('dialog').waitFor();
  };
  const label = (name) =>
    page
      .getByRole('dialog')
      .getByLabel(new RegExp('^' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const fill = (name, value) => label(name).fill(value);
  const select = (name, value) => label(name).selectOption(value);
  const save = async () => {
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Confirmar registro', exact: true })
      .click();
    await page.getByRole('dialog').waitFor({ state: 'hidden', timeout: 12000 });
    await page.waitForFunction(() => !document.body.textContent.includes('Carregando registros'));
  };
  const pickPatient = async () => {
    await page
      .getByRole('dialog')
      .getByPlaceholder('Nome ou número de prontuário')
      .fill('TEST ONLY');
    await page
      .getByRole('dialog')
      .getByRole('button')
      .filter({ hasText: 'TEST ONLY Patient' })
      .click();
  };
  const done = async (name) => {
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
      false,
      `Desktop overflow: ${name}`,
    );
    await page.screenshot({ path: path.join(output, name + '.png'), fullPage: true });
    report.push({ phase: name, status: 'passed' });
  };

  await go('/agendamento');
  await open('Novo recurso');
  await fill('Código do recurso', 'UI-CONSULT');
  await fill('Nome do recurso', 'TEST ONLY Consultório UI');
  await select('Tipo', 'consultation_room');
  await save();
  const room = store.state.CareResource.find((row) => row.code === 'UI-CONSULT');
  assert.ok(room);
  await open('Nova oferta');
  await select('Recurso', room.id);
  await select('Profissional / vínculo', 'TEST-ENGAGEMENT');
  await fill('Início', '2030-01-05T07:00');
  await fill('Término', '2030-01-05T08:00');
  await fill('Cota de pacientes', '1');
  await save();
  const slot = store.state.CareScheduleSlot[0];
  assert.ok(slot);
  await open('Novo agendamento');
  await pickPatient();
  await select('Oferta de horário', slot.id);
  await fill('Código do procedimento', 'TEST-PROC');
  await fill('Serviço / procedimento', 'TEST ONLY Atendimento integrado');
  await select('Origem regulatória autorizada', 'UI-REGULATION');
  await save();
  const appointment = store.state.CareAppointment[0];
  assert.equal(appointment.patient_id, patient.id);
  assert.equal(store.state.RegulationRequest[0].status, 'scheduled');
  assert.equal(store.state.RegulationRequest[0].appointment_id, appointment.id);
  await page.reload();
  await page.getByRole('heading').filter({ hasText: appointment.appointment_number }).waitFor();
  assert.equal(store.state.CareAppointment.length, 1);
  await done('01-agenda-oferta-marcacao-recarga');

  await go('/atendimentos');
  await open('Recepcionar e abrir atendimento');
  await select('Fila para emissão da senha', 'TEST-QUEUE');
  await label('Conferi o paciente').check();
  await save();
  const encounter = store.state.ClinicalVisit.find((row) => row.appointment_id === appointment.id);
  assert.ok(encounter);
  assert.equal(store.state.RegulationRequest[0].visit_id, encounter.id);
  assert.equal(store.state.RegulationRequest[0].status, 'attended');
  assert.equal(store.state.RegulationRequest[0].mira_status, 'pending');
  assert.equal(store.state.Patient.length, 1);
  assert.equal(store.state.QueueTicket.length, 1);
  const link = page.getByRole('link', { name: 'Abrir episódio no PEP' });
  assert.ok((await link.getAttribute('href')).includes(`visitId=${encounter.id}`));
  await open('Rever recepção / senha');
  await label('Conferi o paciente').check();
  await save();
  assert.equal(
    store.state.ClinicalVisit.filter((row) => row.appointment_id === appointment.id).length,
    1,
  );
  assert.equal(store.state.QueueTicket.length, 1);
  await done('02-recepcao-episodio-senha-idempotencia');

  await go('/guias');
  await open('Nova guia');
  await pickPatient();
  await select('Episódio vinculado', encounter.id);
  await fill('Código do procedimento', 'TEST-PROC');
  await fill('Procedimento', 'TEST ONLY Atendimento integrado');
  await fill('Quantidade solicitada', '2');
  await select('Instrumento', 'APAC');
  await save();
  const guide = store.state.CareAuthorization[0];
  assert.equal(guide.status, 'pending');
  await open('Registrar decisão recebida');
  await fill('Número da autorização recebida', 'TEST-UI-AUTH');
  await fill('Quantidade autorizada', '2');
  await fill('Vigência inicial', '2030-01-01');
  await fill('Vigência final', '2030-01-31');
  await fill('Referência da evidência', 'TEST ONLY documento recebido');
  await fill('Registro da decisão recebida', 'TEST ONLY decisão favorável documentada');
  await save();
  assert.equal(guide.status, 'authorized');
  await done('03-guia-quantidade-vigencia-evidencia');

  await go('/patrimonio');
  await open('Novo ativo');
  await fill('Código patrimonial', 'UI-ASSET');
  await fill('Nome do equipamento / bem', 'TEST ONLY Equipamento UI');
  await fill('Número de série', 'TEST-SERIAL');
  await fill('Localização física', 'TEST ONLY Sala de apoio');
  await select('Responsável vinculado', user.id);
  await save();
  const asset = store.state.HospitalAsset[0];
  assert.ok(asset);
  await open('Transferir localização / responsável');
  await fill('Nova localização', 'TEST ONLY Centro Cirúrgico');
  await fill('Justificativa / evidência', 'TEST ONLY transferência física');
  await save();
  assert.equal(asset.location, 'TEST ONLY Centro Cirúrgico');
  await done('04-patrimonio-identidade-transferencia');

  await go('/centro-cirurgico');
  await open('Cadastrar sala');
  await fill('Código do recurso', 'UI-OR');
  await fill('Nome do recurso', 'TEST ONLY Sala Cirúrgica UI');
  await save();
  const or = store.state.CareResource.find((row) => row.code === 'UI-OR');
  await open('Novo caso cirúrgico');
  await pickPatient();
  await select('Episódio cirúrgico', encounter.id);
  await fill('Código do procedimento', 'TEST-PROC');
  await fill('Procedimento programado', 'TEST ONLY Cirurgia UI');
  await fill('Início programado', '2030-01-06T09:00');
  await fill('Término programado', '2030-01-06T10:00');
  await select('Sala cirúrgica', or.id);
  await select('Guia vinculada ao caso', guide.id);
  await label('TEST ONLY Professional').check();
  await label('UI-ASSET').check();
  await save();
  const surgical = store.state.SurgicalCase[0];
  assert.equal(surgical.visit_id, encounter.id);
  await done('05-cirurgia-sala-equipe-equipamento-episodio');

  await go('/manutencao');
  await open('Nova OS');
  await select('Ativo', asset.id);
  await select('Responsável pela execução', user.id);
  await fill('Necessidade / problema informado', 'TEST ONLY falha de equipamento');
  await label('Esta OS torna').check();
  await save();
  const order = store.state.MaintenanceWorkOrder[0];
  assert.equal(asset.status, 'maintenance');
  await go('/centro-cirurgico');
  await open('Confirmado');
  await fill('Motivo / registro da operação', 'TEST ONLY conferência operacional');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Confirmar registro', exact: true })
    .click();
  await page
    .getByRole('dialog')
    .getByRole('alert')
    .filter({ hasText: /indisponível|manutenção/ })
    .waitFor();
  assert.equal(surgical.status, 'planned');
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar', exact: true }).click();
  await done('06-manutencao-bloqueia-confirmacao-cirurgica');

  await go('/manutencao');
  await open('Em execução');
  await save();
  assert.equal(order.status, 'in_progress');
  await open('Concluída');
  await fill('Registro da execução', 'TEST ONLY manutenção concluída e conferida');
  await save();
  assert.equal(order.status, 'completed');
  assert.equal(asset.status, 'maintenance');
  await open('Novo plano');
  await select('Ativo', asset.id);
  await fill('Nome do plano preventivo', 'TEST ONLY Preventiva configurada');
  await fill('Periodicidade definida', '30');
  await fill('Próxima data programada', '2020-01-01');
  await fill('Referência do fabricante', 'TEST ONLY plano aprovado pelo responsável');
  await save();
  await page.getByRole('button', { name: 'Planos preventivos', exact: true }).click();
  await open('Gerar OS deste ciclo vencido');
  await save();
  assert.equal(store.state.MaintenanceWorkOrder.filter((row) => row.plan_id).length, 1);
  await open('Gerar OS deste ciclo vencido');
  await save();
  assert.equal(store.state.MaintenanceWorkOrder.filter((row) => row.plan_id).length, 1);
  await done('07-os-conclusao-plano-ciclo-sem-duplicacao');
  await go('/patrimonio');
  await open('Registrar liberação do ativo');
  await fill('Justificativa / evidência', 'TEST ONLY liberação pelo responsável após conferência');
  await save();
  assert.equal(asset.status, 'active');
  await go('/centro-cirurgico');
  for (const status of ['Confirmado', 'Em sala', 'Em recuperação', 'Concluído']) {
    await open(status);
    await fill('Motivo / registro da operação', 'TEST ONLY confirmação da etapa pela equipe');
    await save();
  }
  assert.equal(surgical.status, 'completed');
  assert.equal(encounter.status, 'open');
  await done('08-cirurgia-recuperacao-nao-encerra-episodio');

  await go('/leitos');
  await open('Novo leito');
  await fill('Código do leito', 'UI-BED');
  await fill('Identificação do leito', 'TEST ONLY Leito UI');
  await save();
  const bed = store.state.BedResource[0];
  await open('Ocupar leito');
  await select('Episódio a vincular', encounter.id);
  await fill('Motivo / registro da operação', 'TEST ONLY ocupação registrada');
  await save();
  assert.equal(bed.availability_status, 'occupied');
  await open('Registrar saída → higienização');
  await fill('Motivo / registro da operação', 'TEST ONLY saída física do leito');
  await save();
  assert.equal(bed.availability_status, 'cleaning');
  assert.equal(encounter.status, 'open');
  await done('09-saida-do-leito-exige-higienizacao');
  await open('Conferir limpeza e liberar');
  await label('Higienização concluída').check();
  await fill('Motivo / registro da operação', 'TEST ONLY limpeza concluída e conferida');
  await save();
  assert.equal(bed.availability_status, 'available');

  store.state.BillingEvent = [
    {
      id: 'UI-PRODUCTION',
      organization_id: 'TEST-ORG',
      unit_id: 'TEST-UNIT',
      patient_id: patient.id,
      visit_id: encounter.id,
      procedure_code: 'TEST-PROC',
      procedure_name: 'TEST ONLY produção fictícia para teste de vínculo',
      performed_at: '2030-01-05T10:00:00Z',
      quantity: 1,
      payer_type: 'SUS',
      billing_type: 'APAC',
      competence: '2030-01',
      status: 'validation',
      batch_id: '',
      created_at: '2030-01-05T12:00:00Z',
      created_by_id: user.id,
    },
  ];
  await go('/faturamento');
  await page.getByRole('button', { name: 'Consultar vínculos' }).click();
  await page.getByLabel('Produção existente').selectOption('UI-PRODUCTION');
  await page.getByLabel('Guia do mesmo paciente/procedimento').selectOption(guide.id);
  await page.getByRole('button', { name: 'Vincular e encaminhar à revalidação' }).click();
  await page.getByRole('status').filter({ hasText: 'Guia vinculada' }).waitFor();
  assert.equal(store.state.BillingEvent[0].care_authorization_id, guide.id);
  assert.equal(store.state.BillingEvent[0].status, 'validation');
  await done('10-guia-producao-revalidacao-sem-remessa');
  assert.equal(errors.length, 0, errors.join('\n'));
  await context.close();

  for (const viewport of [
    { width: 1440, height: 1000 },
    { width: 390, height: 844 },
  ])
    for (const theme of ['light', 'dark']) {
      const c = await browser.newContext({ viewport, timezoneId: 'America/Sao_Paulo' });
      await c.route('**/*', (route) =>
        route.request().url().startsWith(origin) ? route.continue() : route.abort(),
      );
      const p = await c.newPage();
      const js = [];
      p.on('pageerror', (error) => js.push(error.message));
      for (const route of [
        '/agendamento',
        '/atendimentos',
        '/guias',
        '/centro-cirurgico',
        '/leitos',
        '/patrimonio',
        '/manutencao',
      ]) {
        await p.goto(`${origin}${route}?theme=${theme}`);
        await p.waitForFunction(() => !document.body.textContent.includes('Carregando registros'));
        await p.locator('article').first().waitFor();
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1),
          false,
          `${route} overflow ${viewport.width} ${theme}`,
        );
        await p.screenshot({
          path: path.join(output, `${route.slice(1)}-${viewport.width}-${theme}.png`),
          fullPage: true,
        });
      }
      assert.equal(js.length, 0, js.join('\n'));
      report.push({ phase: 'responsive-seven-pages', viewport, theme, status: 'passed' });
      await c.close();
    }
  return {
    phases: report,
    workflow_phases: 10,
    responsive_configurations: 28,
    patient_count: store.state.Patient.length,
    linked_episode_count: store.state.ClinicalVisit.filter((row) => row.appointment_id).length,
    ticket_count: store.state.QueueTicket.length,
    institutional_data_changed: false,
    clinical_records_created: store.state.ClinicalRecord?.length || 0,
    regulatory_episode_linked:
      store.state.RegulationRequest[0].visit_id ===
      store.state.ClinicalVisit.find((row) => row.appointment_id)?.id,
    scope:
      'Synthetic operational fixture persisted only in server memory across preview reloads. PEP URL linkage tested; full clinical record editing not executed by this UI suite.',
  };
}
