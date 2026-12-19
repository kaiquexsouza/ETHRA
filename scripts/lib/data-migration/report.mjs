import { readEntity, readManifest } from './export.mjs';
import { columnName, isReferenceColumn, resolveRelation, statusField } from './model.mjs';
import { normalizeDocument } from './normalize.mjs';

// Gravidade: "importacao" impede importar já; "restricao" só falha com as restrições da etapa 6.
export const SEVERITY = { import: 'importacao', constraint: 'restricao', warning: 'aviso' };
const SAMPLE = 20;

function collector() {
  const findings = new Map();
  return {
    add(kind, severity, entity, column, id, extra = {}) {
      const key = [kind, entity, column, extra.target || ''].join('|');
      const finding = findings.get(key) || {
        kind,
        severity,
        entity,
        column,
        ...extra,
        count: 0,
        sample_ids: [],
      };
      finding.count += 1;
      if (finding.sample_ids.length < SAMPLE) finding.sample_ids.push(id);
      findings.set(key, finding);
    },
    push: (finding) => findings.set(Symbol(), finding),
    list: () => [...findings.values()],
  };
}

const isEmpty = (value) => value === null || value === undefined || value === '';

/**
 * Lê a exportação e aponta o que o PostgreSQL recusaria. A saída traz só ids e nomes de
 * coluna, nunca valores, porque a exportação tem dado pessoal (CPF, CNS, nomes).
 */
export async function buildConstraintReport({ dir, model }) {
  const manifest = readManifest(dir);
  const entities = Object.keys(manifest.entities);
  const ids = new Map();
  for (const entity of entities) {
    const set = new Set();
    for await (const document of readEntity(dir, entity)) set.add(document.id);
    ids.set(entity, set);
  }
  const exists = (target, value) => ids.get(target)?.has(value);
  const out = collector();
  const notNull = model.constraints.not_null || {};

  for (const entity of entities) {
    const schema = model.schemas.get(entity);
    const properties = schema.properties || {};
    const required = new Set(schema.required || []);
    const rules = (model.constraints.unique || []).filter((rule) => rule.entity === entity);
    const groups = rules.map(() => new Map());
    const references = Object.entries(properties)
      .filter(([name, property]) => isReferenceColumn(name, property))
      .map(([name]) => [name, resolveRelation(model.relations, entity, name)])
      .filter(([, relation]) => relation?.targets);

    for await (const document of readEntity(dir, entity)) {
      const { row, notes } = normalizeDocument(schema, document);
      const id = row.id;
      for (const name of notes.invalid)
        out.add('valor_invalido', SEVERITY.import, entity, name, id);
      for (const name of notes.dropped)
        out.add('campo_fora_do_schema', SEVERITY.warning, entity, name, id);
      for (const name of notes.emptied)
        out.add('vazio_vira_nulo', SEVERITY.warning, entity, name, id);
      for (const name of notes.truncated)
        out.add('valor_cortado', SEVERITY.warning, entity, name, id);
      for (const name of notes.defaulted)
        out.add('padrao_aplicado', SEVERITY.warning, entity, name, id);
      if (!row.created_date || !row.updated_date)
        out.add('obrigatorio_ausente', SEVERITY.import, entity, 'created_date/updated_date', id);

      for (const [name, property] of Object.entries(properties)) {
        const value = row[columnName(name)];
        if (required.has(name) && value === null && !notes.invalid.includes(name))
          out.add('obrigatorio_ausente', SEVERITY.import, entity, name, id);
        else if (required.has(name) && value === '' && notNull.required_text_not_empty)
          out.add('obrigatorio_vazio', SEVERITY.constraint, entity, name, id);
        if (
          notNull.columns_with_default &&
          property.default !== undefined &&
          !required.has(name) &&
          name in document &&
          value === null
        )
          out.add('nulo_com_padrao', SEVERITY.constraint, entity, name, id);
      }

      for (const [name, relation] of references) {
        const value = row[columnName(name)];
        if (isEmpty(value)) continue;
        if (!relation.targets.some((target) => exists(target, value)))
          out.add('orfao', SEVERITY.constraint, entity, name, id, {
            target: relation.targets.join('|'),
          });
      }

      rules.forEach((rule, index) => {
        const status = row[columnName(statusField(rule))];
        if (rule.except_status?.includes(status)) return;
        if (rule.only_status && !rule.only_status.includes(status)) return;
        const key = rule.columns.map((column) => row[columnName(column)]);
        if (key.some(isEmpty)) return;
        const text = JSON.stringify(key);
        const group = groups[index].get(text) || [];
        group.push(id);
        groups[index].set(text, group);
      });
    }

    rules.forEach((rule, index) => {
      const duplicated = [...groups[index].values()].filter((group) => group.length > 1);
      if (!duplicated.length) return;
      out.push({
        kind: 'duplicado',
        severity: SEVERITY.constraint,
        entity,
        column: rule.columns.join('+'),
        count: duplicated.reduce((sum, group) => sum + group.length, 0),
        groups: duplicated.length,
        sample_groups: duplicated.slice(0, SAMPLE),
      });
    });
  }

  const findings = out
    .list()
    .sort((a, b) => a.severity.localeCompare(b.severity) || a.entity.localeCompare(b.entity));
  const summary = Object.fromEntries(
    Object.values(SEVERITY).map((severity) => [
      severity,
      findings.filter((finding) => finding.severity === severity).length,
    ]),
  );
  return {
    format: 'ethra-constraint-report-v1',
    export_started_at: manifest.started_at,
    total_records: manifest.total,
    summary,
    importable: summary[SEVERITY.import] === 0,
    findings,
  };
}

// Resumo legível do relatório, só com contagens e nomes.
export function reportMarkdown(report) {
  const lines = [
    '# Relatório de restrições da migração',
    '',
    `Exportação de ${report.export_started_at}, ${report.total_records} registros.`,
    `Impede importar: ${report.summary.importacao} · Falha nas restrições novas: ${report.summary.restricao} · Avisos: ${report.summary.aviso}`,
    '',
    '| Gravidade | Tipo | Entidade | Coluna | Alvo | Registros |',
    '| --- | --- | --- | --- | --- | --- |',
    ...report.findings.map(
      (f) =>
        `| ${f.severity} | ${f.kind} | ${f.entity} | ${f.column} | ${f.target || ''} | ${f.count} |`,
    ),
    '',
  ];
  return lines.join('\n');
}
