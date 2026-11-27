// Export only a freshly authorized server report; never append DOM content or other conversations.
const valueText = (value) =>
  value === null || value === undefined
    ? 'não informado'
    : Array.isArray(value)
      ? value.map(valueText).join(' · ')
      : typeof value === 'object'
        ? JSON.stringify(value)
        : String(value);
export const escapeHtml = (value) =>
  valueText(value).replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
export function csvCell(value) {
  let text = valueText(value);
  // Formula injection includes leading whitespace and control characters, not just a leading equals sign.
  if (/^[\s\u0000-\u001f\ufeff]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function verify(report) {
  if (
    !report?.report?.authorizationRechecked ||
    !report.report.verifiedAtExport ||
    report.mode !== 'lab' ||
    report.synthetic !== true ||
    !Array.isArray(report.results)
  )
    throw new Error('Relatório não revalidado no servidor.');
}
export function createCsvReport(report) {
  verify(report);
  const lines = [];
  const row = (...values) => lines.push(values.map(csvCell).join(';'));
  row('ETHRA CORTEX LAB', report.report.watermark);
  row('Unidade', report.unitId);
  row('Perfil de teste', report.personaId);
  row('Data dos dados', report.asOf);
  row('Gerado em', report.generatedAt);
  row('Versão', report.datasetVersion);
  row('Escopo', report.scopeKey);
  for (const result of report.results) {
    row('');
    row('Consulta', result.title);
    row('Tipo', 'Afirmação', 'Fontes');
    result.facts.forEach((fact) => row(fact.kind, fact.text, fact.evidenceKeys.join(' | ')));
    for (const table of result.tables) {
      row('Tabela', table.title);
      row(...table.columns.map((column) => column.label), 'Fontes');
      table.rows.forEach((item) =>
        row(...table.columns.map((column) => item[column.key]), item.evidenceKeys.join(' | ')),
      );
    }
    result.limitations.forEach((limit) => row('Limite / metodologia', limit));
  }
  row('');
  row('Fontes', 'Entidade', 'Identificador', 'Campos', 'Data dos dados');
  report.sources.forEach((source) =>
    row(source.label, source.entity, source.id, (source.fields || []).join(', '), source.asOf),
  );
  return '\ufeff' + lines.join('\r\n');
}
export function createHtmlReport(report) {
  verify(report);
  const e = escapeHtml;
  const results = report.results
    .map(
      (result) =>
        `<section><h2>${e(result.title)}</h2>${result.facts.map((fact) => `<p><strong>${e(fact.kind)}</strong> — ${e(fact.text)}<small>Fontes: ${e(fact.evidenceKeys.join(' · '))}</small></p>`).join('')}${result.tables.map((table) => `<h3>${e(table.title)}</h3><table><thead><tr>${table.columns.map((c) => `<th>${e(c.label)}</th>`).join('')}</tr></thead><tbody>${table.rows.map((r) => `<tr>${table.columns.map((c) => `<td>${e(r[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`).join('')}${result.limitations.map((limit) => `<p class="limit">${e(limit)}</p>`).join('')}</section>`,
    )
    .join('');
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'none'; connect-src 'none'; frame-src 'none'"><title>Relatório ETHRA Cortex LAB</title><style>body{font:14px/1.65 system-ui,sans-serif;color:#182c38;margin:40px auto;max-width:1100px;padding:0 24px}h1{font-size:28px}h2{margin:32px 0 12px}small{display:block;color:#506473;overflow-wrap:anywhere;font-size:10px}.watermark{background:#e5f2ef;border:1px solid #93bdb5;padding:14px}.meta,.limit{font-size:12px;color:#526573}table{border-collapse:collapse;width:100%;font-size:12px}td,th{padding:8px;border:1px solid #c9d6dc;text-align:left;overflow-wrap:anywhere}th{background:#eef3f5}section{break-inside:avoid-page}@media print{body{margin:0;max-width:none}.watermark{font-weight:bold}thead{display:table-header-group}}</style></head><body><h1>ETHRA Cortex · Relatório de consulta</h1><p class="watermark">${e(report.report.watermark)}</p><p class="meta">Perfil: ${e(report.personaId)} · Unidade: ${e(report.unitId)}<br>Dados em ${e(report.asOf)} · Emitido em ${e(report.generatedAt)}<br>Versão ${e(report.datasetVersion)} · Relatório ${e(report.report.reportId)}</p>${results}<h2>Fontes e rastreabilidade</h2>${report.sources.map((source) => `<p><strong>${e(source.label)}</strong><small>${e(source.key)} · ${e((source.fields || []).join(', '))} · ${e(source.asOf)}</small></p>`).join('')}<p class="limit">Relatório revalidado no laboratório. Não representa documento clínico, aprovação, comprovação de pagamento ou remessa institucional.</p></body></html>`;
}
export function downloadReport(report, format) {
  const html = format === 'html',
    content = html ? createHtmlReport(report) : createCsvReport(report);
  const blob = new Blob([content], {
    type: html ? 'text/html;charset=utf-8' : 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob),
    anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ETHRA-Cortex-LAB-${report.generatedAt.slice(0, 10)}.${html ? 'html' : 'csv'}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
