// Synthetic identifiers with check digits permit local form validation.
// They were not looked up and must never be treated as verified registrations.
function demoCnpj(index) {
  let digits = `99999999${String(9000 + index).padStart(4, '0')}`;
  for (const weights of [
    [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
    [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2],
  ]) {
    const rest = [...digits].reduce((sum, digit, i) => sum + Number(digit) * weights[i], 0) % 11;
    digits += rest < 2 ? '0' : String(11 - rest);
  }
  return digits;
}

export async function seedSupply(c) {
  const { ensure, scope, date, instant, presenter, operators, db } = c;
  const notes = '[DEMO] Registro fictício para apresentação. Sem operação comercial real.';
  c.suppliers = [];
  for (const [i, name, category] of [
    [1, 'Suprimentos Nuvem', 'Materiais assistenciais'],
    [2, 'Clínica Horizonte Azul', 'Serviços médicos'],
    [3, 'Tecnologia Ponto de Luz', 'Tecnologia'],
    [4, 'Engenharia Cedro', 'Manutenção'],
    [5, 'Distribuidora Girassol', 'Materiais assistenciais'],
    [6, 'Nutrição Jardim', 'Alimentação'],
  ]) {
    c.suppliers.push(
      await ensure('Supplier', `${i}`, {
        organization_id: c.organizationId,
        cnpj: demoCnpj(i),
        legal_name: `[DEMO] ${name}`,
        trade_name: `[DEMO] ${name}`,
        email: `fornecedor${i}@demo.ethra.local`,
        category,
        business_scopes: ['purchase', 'contracting'],
        registry_source: 'manual',
        registry_lookup_status: 'not_configured',
        registration_status: '[DEMO] Identificador sintético, não verificado',
        fiscal_regularity_status: 'pending',
        status: 'active',
      }),
    );
  }
  const processSpecs = [
    ['solicitar', 'purchase', 'Reposição de luvas para a Farmácia', 'coordinator_approval'],
    ['devolvida', 'purchase', 'Ajustar especificação de material', 'returned_to_requester'],
    ['analise', 'purchase', 'Aquisição de seringas', 'department_analysis'],
    ['cotacao', 'purchase', 'Comparativo de materiais assistenciais', 'pricing'],
    ['recebimento', 'purchase', 'Recebimento de material de escritório', 'receiving'],
    ['contratar', 'contracting', 'Contratação de exames de imagem', 'coordinator_approval'],
    ['juridico', 'contracting', 'Revisão de serviços de tecnologia', 'legal_review'],
    ['assinatura', 'contracting', 'Formalização de serviços de nutrição', 'signatures'],
    ['medico', 'contracting', 'Serviços médicos ambulatoriais', 'contract_monitoring'],
    ['manutencao', 'contracting', 'Manutenção de equipamentos', 'contract_monitoring'],
  ];
  c.processes = {};
  for (const [key, type, title, targetStage] of processSpecs) {
    const destination = type === 'purchase' ? 'Compras' : 'Contratos';
    const created = await c.once(`process-create-${key}`, () =>
      c.call(
        'secureProcessAction',
        {
          action: 'create_process',
          commandId: `demo-process-create-${key}`,
          form: {
            unit_id: scope.unit_id,
            process_type: type,
            priority: key === 'solicitar' ? 'urgent' : 'normal',
            subject: `[DEMO] ${title}`,
            description: `${notes} Cenário: ${title}.`,
            requester_department_id: c.departments['Farmácia'].id,
            target_department_id: c.departments[destination].id,
            partnership_id: c.partnership.id,
            work_plan_id: c.workPlan.id,
            goal_id: c.goals[1].id,
            funding_source_id: c.funding.id,
            funding_destination_confirmed: true,
          },
          requestItems:
            type === 'purchase'
              ? [
                  {
                    description: `[DEMO] ${key === 'recebimento' ? 'Papel A4' : 'Material assistencial'}`,
                    specification: 'Material fictício; não utilizar em assistência real.',
                    quantity: 100,
                    unit: 'UN',
                  },
                ]
              : [],
        },
        operators.solicitante,
      ),
    );
    let process = created.process || created.result?.process;
    if (!process?.id)
      throw new Error(`Processo ${key} sem identificador: ${JSON.stringify(created)}`);
    await c.remember('Process', key, process);
    if (targetStage === 'returned_to_requester') {
      await c.once(`process-return-${key}`, () =>
        c.call(
          'secureProcessAction',
          {
            processId: process.id,
            commandId: `demo-process-return-${key}`,
            movementType: 'coordinator_returned',
            actionLabel: '[DEMO] Chefia solicitou ajuste',
            note: '[DEMO] Informar o tamanho e a apresentação do material.',
            patch: {
              status: 'returned',
              current_stage: 'coordinator_approval',
              current_department_id: c.departments['Farmácia'].id,
              current_responsible_user_id: operators.solicitante.id,
              coordinator_approval_status: 'returned',
              returned_reason: '[DEMO] Especificação incompleta.',
            },
          },
          c.people['Farmácia'],
        ),
      );
    } else if (targetStage !== 'coordinator_approval') {
      await c.once(`process-approve-${key}`, () =>
        c.call(
          'secureProcessAction',
          {
            processId: process.id,
            commandId: `demo-process-approve-${key}`,
            movementType: 'coordinator_approved',
            actionLabel: '[DEMO] Aprovação da chefia',
            note: '[DEMO] Aprovação fictícia pelo responsável do setor.',
            patch: {
              status: 'in_progress',
              current_stage: 'department_analysis',
              current_department_id: c.departments[destination].id,
              current_responsible_user_id: c.people[destination].id,
              coordinator_approval_status: 'approved',
              coordinator_approved_by_user_id: c.people['Farmácia'].id,
              coordinator_approved_by_name: c.people['Farmácia'].full_name,
              coordinator_approved_at: instant(),
            },
          },
          c.people['Farmácia'],
        ),
      );
      if (targetStage !== 'department_analysis')
        await c.once(`process-stage-${key}`, () =>
          c.call(
            'secureProcessAction',
            {
              processId: process.id,
              commandId: `demo-process-stage-${key}`,
              movementType: 'stage_changed',
              actionLabel: '[DEMO] Preparação de cenário de apresentação',
              note: `${notes} Inicialização didática na etapa ${targetStage}; não representa conclusão real das etapas anteriores.`,
              patch: {
                current_stage: targetStage,
                current_department_id:
                  c.departments[targetStage === 'legal_review' ? 'Jurídico' : destination].id,
              },
            },
            presenter,
          ),
        );
    }
    c.processes[key] = await db.Process.get(process.id);
  }
  for (const key of ['cotacao', 'recebimento']) {
    const process = c.processes[key];
    const items = await db.PurchaseItem.filter({ process_id: process.id });
    for (const [index, supplier] of [c.suppliers[0], c.suppliers[4], c.suppliers[2]].entries()) {
      const unitPrice = 7.5 + index * 1.2;
      const quotation = await ensure('Quotation', `${key}-${index}`, {
        ...scope,
        process_id: process.id,
        supplier_id: supplier.id,
        supplier_name: supplier.legal_name,
        supplier_cnpj: supplier.cnpj,
        quote_date: date(),
        valid_until: date(30),
        payment_terms: '[DEMO] 30 dias',
        delivery_terms: '[DEMO] 5 dias',
        subtotal_value: unitPrice * 100,
        total_value: unitPrice * 100,
        status: key === 'recebimento' && index === 0 ? 'selected' : 'received',
        notes,
      });
      await ensure('QuotationItem', `${key}-${index}`, {
        ...scope,
        process_id: process.id,
        quotation_id: quotation.id,
        purchase_item_id: items[0].id,
        quantity: 100,
        unit_price: unitPrice,
        total_price: unitPrice * 100,
        brand: '[DEMO] Marca didática',
        notes,
      });
    }
    const quotationItems = await db.QuotationItem.filter({ process_id: process.id });
    const quotations = await db.Quotation.filter({ process_id: process.id });
    const selected = quotations.find((row) => row.supplier_id === c.suppliers[0].id);
    await ensure('QuotationMap', key, {
      ...scope,
      process_id: process.id,
      process_type: 'purchase',
      map_number: `DEMO-MAPA-${key}`,
      criterion: 'lowest_global_price',
      quotation_ids: quotations.map((row) => row.id),
      recommended_quotation_id: selected.id,
      ...(key === 'recebimento'
        ? {
            selected_quotation_id: selected.id,
            selected_supplier_id: c.suppliers[0].id,
            selected_supplier_name: c.suppliers[0].legal_name,
            selection_justification: '[DEMO] Inicialização do cenário de recebimento.',
          }
        : {}),
      generated_by_id: operators.compras.id,
      generated_by_name: operators.compras.full_name,
      generated_at: instant(),
      snapshot: {
        demo: true,
        notes,
        protocol_number: process.protocol_number,
        subject: process.subject,
        unit_code: c.units[0].code,
        criterion: 'Menor valor global',
        items,
        quotations: quotations.map((row) => ({
          ...row,
          items: quotationItems.filter((item) => item.quotation_id === row.id),
        })),
        recommended_quotation_id: selected.id,
      },
      status: key === 'recebimento' ? 'approved' : 'generated',
    });
  }
  c.contracts = [];
  for (const [index, key, supplierIndex, value] of [
    [1, 'medico', 1, 240000],
    [2, 'manutencao', 3, 60000],
  ]) {
    const process = c.processes[key],
      supplier = c.suppliers[supplierIndex];
    const contract = await ensure('Contract', key, {
      ...scope,
      process_id: process.id,
      origin_mode: 'process',
      origin_protocol_number: process.protocol_number,
      supplier_id: supplier.id,
      supplier_name: supplier.legal_name,
      supplier_cnpj: supplier.cnpj,
      contract_number: `APRES-00${index}/2026`,
      subject: process.subject,
      category: key === 'medico' ? 'Serviços médicos' : 'Manutenção',
      start_date: date(-60),
      end_date: date(index === 1 ? 300 : 28),
      signature_date: date(-65),
      original_value: value,
      current_value: value,
      monthly_value: value / 12,
      financial_model: 'monthly_ceiling',
      monthly_ceiling: value / 12,
      payment_frequency: 'monthly',
      responsible_user_id: operators.contratos.id,
      status: 'active',
      funding_source_id: c.funding.id,
      funding_destination_confirmed: true,
      partnership_id: c.partnership.id,
      work_plan_id: c.workPlan.id,
      notes,
    });
    c.contracts.push(contract);
    const contractFile = await c.document(
      `contrato-${key}`,
      `Resumo didático do contrato ${contract.contract_number}. ${notes}\nNão é instrumento contratual nem assinatura jurídica.`,
      presenter,
    );
    await ensure('ContractDocument', key, {
      ...scope,
      contract_id: contract.id,
      process_id: process.id,
      document_type: 'supporting_document',
      document_name: `[DEMO] Resumo do contrato ${contract.contract_number}`,
      file_uri: contractFile.file_uri,
      file_name: contractFile.file_name,
      uploaded_by_id: presenter.id,
      uploaded_by_name: presenter.full_name,
      uploaded_at: instant(),
      status: 'active',
      notes,
    });
    const file = await c.document(
      `fatura-${key}`,
      `Fatura de simulação do contrato ${contract.contract_number}. Valor: ${value / 12}. ${notes}`,
      presenter,
    );
    await ensure('ContractPayment', key, {
      ...scope,
      contract_id: contract.id,
      process_id: process.id,
      competence: date().slice(0, 7),
      reference_date: date(index === 1 ? -5 : 10),
      invoice_number: `DEMO-FAT-${index}`,
      invoice_value: value / 12,
      paid_value: 0,
      status: 'liquidated',
      source_type: 'manual',
      invoice_file_uri: file.file_uri,
      invoice_file_name: file.file_name,
      created_by_id: operators.contratos.id,
      created_by_name: operators.contratos.full_name,
      created_at: instant(),
      funding_source_id: c.funding.id,
      funding_destination_confirmed: true,
      notes,
    });
  }
  const supplierFile = await c.document(
    'fornecedor',
    `Ficha ilustrativa de ${c.suppliers[0].legal_name}. Identificador sintético e não verificado. ${notes}`,
    presenter,
  );
  await ensure('SupplierDocument', 'cadastro', {
    ...scope,
    supplier_id: c.suppliers[0].id,
    document_type: 'other',
    document_name: '[DEMO] Ficha ilustrativa do fornecedor',
    file_uri: supplierFile.file_uri,
    file_name: supplierFile.file_name,
    uploaded_by_id: presenter.id,
    uploaded_by_name: presenter.full_name,
    uploaded_at: instant(),
    source: 'manual',
    verification_status: 'pending',
    status: 'active',
    notes,
  });
  await c.once('finance-sync', () =>
    c.call(
      'financialCoreGateway',
      { action: 'sync_titles', unitId: scope.unit_id },
      operators.financeiro,
    ),
  );
  const payment = await db.ContractPayment.get(c.state.records['ContractPayment:medico']);
  const titles = await db.FinancialTitle.filter({ origin_entity_id: payment.id });
  if (!titles.length) throw new Error('A fatura fictícia não gerou título financeiro.');
  await c.once('finance-partial', () =>
    c.call(
      'financialCoreGateway',
      {
        action: 'settle',
        unitId: scope.unit_id,
        titleId: titles[0].id,
        commandId: 'demo-finance-partial-001',
        amount: 5000,
        settlementDate: date(),
        financialAccountId: c.financialAccount.id,
        paymentMethod: 'cash',
        notes,
      },
      operators.financeiro,
    ),
  );
  c.locations = [];
  for (const [key, department, type] of [
    ['central', 'Almoxarifado', 'central'],
    ['farmacia', 'Farmácia', 'sector'],
  ])
    c.locations.push(
      await ensure('InventoryLocation', key, {
        ...scope,
        code: `DEMO-${key.toUpperCase()}`,
        name: `[DEMO] ${department}`,
        department_id: c.departments[department].id,
        location_type: type,
        allow_negative: false,
        responsible_position_id: c.positions[department].id,
        status: 'active',
        notes,
      }),
    );
  // Minimal stock taxonomy: a purchased item that is new to the catalogue must be
  // classified (group/subgroup) on its first receipt. Without it the warehouse step
  // of the end-to-end purchase cannot be completed.
  c.inventoryGroups = {};
  for (const [groupCode, groupName, subgroups] of [
    [
      'MMH',
      'Material médico-hospitalar',
      [
        ['EPI', 'Luvas e EPIs'],
        ['SER', 'Seringas e agulhas'],
        ['CUR', 'Curativos e compressas'],
      ],
    ],
    ['ADM', 'Material administrativo', [['PAP', 'Papelaria']]],
    ['HIG', 'Higiene e limpeza', [['SAN', 'Saneantes']]],
  ]) {
    const group = await ensure('InventoryProductGroup', groupCode, {
      organization_id: c.organizationId,
      code: `DEMO-${groupCode}`,
      name: `[DEMO] ${groupName}`,
      description: notes,
      status: 'active',
      created_at: instant(),
    });
    c.inventoryGroups[groupCode] = group;
    for (const [index, [subCode, subName]] of subgroups.entries())
      await ensure('InventoryProductSubgroup', `${groupCode}-${subCode}`, {
        organization_id: c.organizationId,
        group_id: group.id,
        code: `DEMO-${groupCode}-${subCode}`,
        name: `[DEMO] ${subName}`,
        sort_order: index + 1,
        description: notes,
        status: 'active',
        created_at: instant(),
      });
  }
  c.products = [];
  for (const [index, name, quantity, minimum, expiry] of [
    [1, 'Luvas de procedimento', 500, 100, 180],
    [2, 'Seringas de treinamento', 15, 50, 25],
    [3, 'Compressa de simulação', 200, 40, 7],
    [4, 'Papel A4', 50, 10, 0],
    [5, 'Álcool cenográfico', 8, 20, 300],
    [6, 'Máscara de treinamento', 250, 50, 150],
  ]) {
    const product = await ensure('InventoryProduct', `${index}`, {
      organization_id: c.organizationId,
      code: `DEMO-P${index}`,
      description: `[DEMO] ${name}`,
      specification: 'Material fictício de apresentação.',
      unit: 'UN',
      minimum_stock: minimum,
      maximum_stock: 1000,
      reorder_point: minimum,
      lot_control: !!expiry,
      expiration_control: !!expiry,
      classification_status: 'pending',
      status: 'active',
      notes,
    });
    c.products.push(product);
    await c.once(`inventory-receipt-${index}`, () =>
      c.call(
        'inventoryGateway',
        {
          action: 'receipt',
          commandId: `demo-inventory-receipt-${index}`,
          unitId: scope.unit_id,
          locationId: c.locations[0].id,
          productId: product.id,
          quantity,
          unitCost: index + 1,
          lotNumber: expiry ? `DEMO-LOTE-${index}` : '',
          ...(expiry ? { expirationDate: date(expiry) } : {}),
          supplierId: c.suppliers[0].id,
          invoiceNumber: `DEMO-NF-${index}`,
          documentReference: '[DEMO] Abertura de estoque fictício',
          notes,
        },
        operators.almoxarifado,
      ),
    );
  }
  const batches = await db.InventoryBatch.filter({
    product_id: c.products[0].id,
    location_id: c.locations[0].id,
  });
  await c.once('inventory-transfer', () =>
    c.call(
      'inventoryGateway',
      {
        action: 'transfer',
        commandId: 'demo-inventory-transfer-001',
        unitId: scope.unit_id,
        sourceLocationId: c.locations[0].id,
        destinationLocationId: c.locations[1].id,
        productId: c.products[0].id,
        batchId: batches[0].id,
        quantity: 50,
        notes,
      },
      operators.almoxarifado,
    ),
  );
  const request = await ensure('InventoryRequest', 'farmacia', {
    ...scope,
    request_number: 'DEMO-REQ-001',
    requester_user_id: operators.solicitante.id,
    requester_name: operators.solicitante.full_name,
    requester_department_id: c.departments['Farmácia'].id,
    source_location_id: c.locations[0].id,
    destination_location_id: c.locations[1].id,
    priority: 'normal',
    status: 'pending',
    requested_at: instant(),
    justification: '[DEMO] Reposição para atendimento simulado.',
    notes,
  });
  await ensure('InventoryRequestItem', 'farmacia', {
    ...scope,
    request_id: request.id,
    product_id: c.products[0].id,
    quantity_requested: 30,
    quantity_approved: 0,
    quantity_delivered: 0,
    notes,
  });
}
