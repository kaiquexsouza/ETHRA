const escapeHtml = (value = '') =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');

const money = (value) =>
  Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });

const printCss = (supplierCount = 3) => `
  @page { size: A4 landscape; margin: 8mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; color: #111827; background: #fff; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 10pt; line-height: 1.3; }
  .sheet { width: 281mm; max-width: 100%; min-height: 194mm; margin: 0 auto; }
  .header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12mm; margin-bottom: 3mm; }
  .title { margin: 0; font-size: 16pt; line-height: 1.1; }
  .map-number { margin-top: 1mm; font-size: 9pt; font-weight: 700; }
  .generated { text-align: right; font-size: 8pt; color: #4b5563; white-space: nowrap; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 1.2mm 8mm; border-top: 1px solid #9ca3af; border-bottom: 1px solid #9ca3af; padding: 2.4mm 0; margin-bottom: 3mm; }
  .meta p { margin: 0; min-width: 0; }
  .meta .wide { grid-column: 1 / -1; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: ${supplierCount > 5 ? '7.4pt' : supplierCount > 4 ? '8pt' : supplierCount > 3 ? '8.8pt' : '9.6pt'}; }
  thead { display: table-header-group; }
  tfoot { display: table-footer-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #9ca3af; padding: 2mm 1.6mm; min-height: 7mm; vertical-align: top; overflow-wrap: anywhere; }
  th { background: #f3f4f6; font-weight: 700; }
  .item { width: ${supplierCount >= 5 ? '28%' : '32%'}; text-align: left; }
  .qty { width: 7%; text-align: right; white-space: nowrap; }
  .unit { width: 7%; white-space: nowrap; }
  .supplier { text-align: center; }
  .supplier-name { display: block; font-size: ${supplierCount > 4 ? '8pt' : '9pt'}; line-height: 1.15; }
  .supplier-doc { display: block; margin-top: .7mm; font-size: ${supplierCount > 4 ? '7pt' : '7.8pt'}; font-weight: 400; color: #4b5563; white-space: nowrap; }
  .value { text-align: right; white-space: nowrap; }
  .value small { display: block; margin-top: .7mm; color: #4b5563; font-weight: 400; }
  .winner { background: #ecfdf5; }
  .winner-label { display: block; margin-top: .7mm; font-size: 7pt; text-transform: uppercase; }
  .decision { margin-top: 4mm; display: grid; gap: 1.2mm; border-top: 1px solid #d1d5db; padding-top: 2.5mm; font-size: 9.5pt; }
  .decision p { margin: 0; }
  .foot { margin-top: 3mm; border-top: 1px solid #e5e7eb; padding-top: 1.5mm; font-size: 7pt; color: #6b7280; }
  @media print {
    html, body { width: auto; min-width: 0; }
    .sheet { width: 281mm; max-width: 281mm; }
  }
`;

export function buildPurchaseQuotationPrintHtml(map) {
  const snapshot = map?.snapshot || {};
  const quotations = snapshot.quotations || [];
  const items = snapshot.items || [];
  const recommended = quotations.find(
    (quotation) => quotation.id === map?.recommended_quotation_id,
  );
  const generatedAt = map?.generated_at ? new Date(map.generated_at).toLocaleString('pt-BR') : '—';

  const supplierHeaders = quotations
    .map(
      (quotation) => `
        <th class="supplier">
          <span class="supplier-name">${escapeHtml(quotation.supplier_name)}</span>
          <span class="supplier-doc">${escapeHtml(quotation.supplier_cnpj || '')}</span>
        </th>`,
    )
    .join('');

  const rows = items
    .map((item) => {
      const cells = quotations
        .map((quotation) => {
          const quotationItem = (quotation.items || []).find(
            (row) => row.purchase_item_id === item.id,
          );
          return `
            <td class="value">
              ${quotationItem ? money(quotationItem.total_price) : '—'}
              <small>Unit.: ${quotationItem ? money(quotationItem.unit_price) : '—'}</small>
            </td>`;
        })
        .join('');
      return `
        <tr>
          <td class="item">
            <strong>${escapeHtml(item.sequence)}. ${escapeHtml(item.description)}</strong>
            ${item.specification ? `<br><small>${escapeHtml(item.specification)}</small>` : ''}
          </td>
          <td class="qty">${escapeHtml(item.quantity)}</td>
          <td class="unit">${escapeHtml(item.unit)}</td>
          ${cells}
        </tr>`;
    })
    .join('');

  const totals = quotations
    .map(
      (quotation) => `
        <th class="value ${quotation.id === map?.recommended_quotation_id ? 'winner' : ''}">
          ${money(quotation.total_value)}
          ${
            quotation.id === map?.recommended_quotation_id
              ? '<span class="winner-label">Menor valor</span>'
              : ''
          }
        </th>`,
    )
    .join('');

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(map?.map_number || 'Mapa de Cotação')}</title>
  <style>${printCss(quotations.length)}</style>
</head>
<body>
  <main class="sheet">
    <header class="header">
      <div>
        <h1 class="title">MAPA DE COTAÇÃO</h1>
        <div class="map-number">${escapeHtml(map?.map_number || '')}</div>
      </div>
      <div class="generated"><strong>ETHRA Hospital OS</strong><br>Gerado em ${escapeHtml(generatedAt)}</div>
    </header>

    <section class="meta">
      <p><strong>Processo:</strong> ${escapeHtml(snapshot.protocol_number || '—')}</p>
      <p><strong>Unidade:</strong> ${escapeHtml(snapshot.unit_code || '—')}</p>
      <p class="wide"><strong>Objeto:</strong> ${escapeHtml(snapshot.subject || '—')}</p>
      <p><strong>Critério:</strong> Menor valor global</p>
      <p><strong>Fornecedores:</strong> ${quotations.length}</p>
    </section>

    <table>
      <thead>
        <tr>
          <th class="item">Item / especificação</th>
          <th class="qty">Qtd.</th>
          <th class="unit">Un.</th>
          ${supplierHeaders}
        </tr>
      </thead>
      <tbody>
        ${rows}
        <tr>
          <th colspan="3">TOTAL GLOBAL</th>
          ${totals}
        </tr>
      </tbody>
    </table>

    <section class="decision">
      <p><strong>Menor valor global recomendado:</strong> ${escapeHtml(
        recommended?.supplier_name || '—',
      )}</p>
      ${
        map?.selected_supplier_name
          ? `<p><strong>Fornecedor selecionado:</strong> ${escapeHtml(map.selected_supplier_name)}</p>`
          : ''
      }
      ${
        map?.selection_justification
          ? `<p><strong>Justificativa da seleção:</strong> ${escapeHtml(map.selection_justification)}</p>`
          : ''
      }
    </section>

    <footer class="foot">
      Documento gerado automaticamente pelo ETHRA a partir do snapshot das cotações do processo.
      Valores e fornecedores refletem a versão do mapa no momento da geração.
    </footer>
  </main>
  <script>window.onload = () => window.print();</script>
</body>
</html>`;
}
