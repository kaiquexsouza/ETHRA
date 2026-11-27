import StatusBadge from '@/components/common/StatusBadge';
import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSearch,
  FileUp,
  Play,
  Save,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { uploadPrivateBillingFile } from '@/lib/privateFiles';
import {
  commitBillingImportRows,
  registerBillingImport,
  saveBillingImportProfile,
  validateBillingImportRows,
} from '@/modules/billing/services/susBillingService';
import {
  SUS_CANONICAL_FIELDS,
  SUS_FILE_FORMAT_LABELS,
  SUS_IMPORT_STATUS_LABELS,
  SUS_IMPORT_TYPE_LABELS,
} from '@/modules/billing/config/susBillingConfig';

const MAX_LOCAL_ROWS = 1000;
const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const extension = (name) => {
  const value = String(name || '').toLowerCase();
  for (const ext of ['xlsx', 'json', 'csv', 'txt', 'xml', 'xls', 'dbf', 'zip'])
    if (value.endsWith(`.${ext}`)) return ext;
  return 'other';
};

const aliases = {
  patient_name: ['paciente', 'nome_paciente', 'usuario', 'nome'],
  patient_cns: ['cns', 'cartao_sus', 'cartao_nacional_saude'],
  patient_cpf: ['cpf', 'cpf_paciente'],
  external_id: [
    'id_regulacao',
    'protocolo',
    'id_externo',
    'codigo_solicitacao',
    'numero_solicitacao',
  ],
  visit_number: ['atendimento', 'numero_atendimento', 'nr_atendimento', 'visit_number'],
  procedure_code: ['procedimento', 'codigo_procedimento', 'procedimento_codigo', 'sigtap'],
  procedure_name: ['descricao_procedimento', 'nome_procedimento'],
  specialty: ['especialidade'],
  authorization_number: ['autorizacao', 'numero_autorizacao', 'apac', 'aih'],
  request_date: ['data_solicitacao', 'solicitacao'],
  scheduled_date: ['agendamento', 'data_agendamento'],
  performed_at: ['data_execucao', 'execucao', 'data_procedimento', 'data_atendimento'],
  status: ['status', 'situacao'],
  cbo: ['cbo'],
  cnes: ['cnes'],
  quantity: ['quantidade', 'qtd'],
  billing_type: ['instrumento', 'tipo_faturamento', 'bpa_apac_aih', 'tipo_registro'],
  batch_number: ['lote', 'numero_lote'],
  accepted_value: ['valor_aceito', 'aprovado'],
  denied_value: ['valor_glosado', 'glosa', 'negado'],
  rejection_code: ['codigo_critica', 'motivo_glosa', 'critica'],
  code: ['codigo', 'cod', 'cnes'],
  description: ['descricao', 'nome', 'estabelecimento', 'nome_fantasia'],
  competence: ['competencia'],
  value: ['valor', 'valor_unitario', 'vl_procedimento'],
  requires_authorization: ['exige_autorizacao', 'autorizacao_obrigatoria'],
  allowed_cbos: ['cbos_permitidos', 'cbo_permitido'],
  allowed_cnes: ['cnes_permitidos', 'cnes_permitido'],
  municipality: ['municipio', 'cidade'],
  state: ['uf', 'estado'],
  municipality_ibge: ['ibge', 'codigo_municipio', 'municipio_ibge'],
  service_codes: ['servicos', 'classificacoes', 'servico_classificacao'],
  cbo_codes: ['cbos', 'cbo_codes'],
  validity_start: ['inicio_vigencia', 'vigencia_inicio'],
  validity_end: ['fim_vigencia', 'vigencia_fim'],
};

function splitDelimited(line, delimiter) {
  const out = [];
  let current = '',
    quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else quoted = !quoted;
      continue;
    }
    if (ch === delimiter && !quoted) {
      out.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  out.push(current.trim());
  return out;
}

function detectDelimiter(line) {
  let best = ';',
    bestCount = 0;
  for (const delimiter of [';', '\t', '|', ',']) {
    const count = String(line || '').split(delimiter).length - 1;
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

function guessMapping(columns, type) {
  const normalized = columns.map((c) => [c, normalize(c)]);
  const result = {};
  for (const [target] of SUS_CANONICAL_FIELDS[type] || []) {
    const options = [target, ...(aliases[target] || [])].map(normalize);
    const found = normalized.find(
      ([, col]) => options.includes(col) || options.some((x) => col.includes(x) || x.includes(col)),
    );
    if (found) result[target] = found[0];
  }
  return result;
}

async function analyzeFile(file) {
  const format = extension(file?.name);
  const result = {
    format,
    delimiter: '',
    columns: [],
    rows: [],
    allRows: [],
    parserStatus: 'not_analyzed',
    truncated: false,
  };
  if (!file) return result;
  if (['xlsx', 'xls', 'dbf', 'zip'].includes(format))
    return { ...result, parserStatus: 'unsupported' };

  const text = await file.text();
  if (format === 'json') {
    const parsed = JSON.parse(text);
    const sourceRows = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.data)
        ? parsed.data
        : [parsed];
    const objects = sourceRows.filter((x) => x && typeof x === 'object' && !Array.isArray(x));
    const allRows = objects.slice(0, MAX_LOCAL_ROWS);
    const columns = [...new Set(allRows.slice(0, 50).flatMap((x) => Object.keys(x)))];
    const normalizedRows = allRows.map((row) =>
      Object.fromEntries(columns.map((c) => [c, String(row[c] ?? '')])),
    );
    return {
      ...result,
      columns,
      rows: normalizedRows.slice(0, 5),
      allRows: normalizedRows,
      parserStatus: columns.length ? 'previewed' : 'error',
      truncated: objects.length > MAX_LOCAL_ROWS,
    };
  }

  if (format === 'xml') {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) return { ...result, parserStatus: 'error' };
    const root = doc.documentElement;
    const children = Array.from(root.children);
    const candidates = (children.length ? children : [root]).slice(0, MAX_LOCAL_ROWS);
    const allRows = candidates.map((node) =>
      Object.fromEntries(
        Array.from(node.children).map((child) => [child.tagName, child.textContent?.trim() || '']),
      ),
    );
    const columns = [...new Set(allRows.slice(0, 50).flatMap((x) => Object.keys(x)))];
    return {
      ...result,
      columns,
      rows: allRows.slice(0, 5),
      allRows,
      parserStatus: columns.length ? 'previewed' : 'unsupported',
      truncated: children.length > MAX_LOCAL_ROWS,
    };
  }

  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (!lines.length) return { ...result, parserStatus: 'error' };
  const delimiter = detectDelimiter(lines[0]);
  const header = splitDelimited(lines[0], delimiter).map((x, i) => x || `coluna_${i + 1}`);
  const dataLines = lines.slice(1, MAX_LOCAL_ROWS + 1);
  const allRows = dataLines.map((line) => {
    const values = splitDelimited(line, delimiter);
    return Object.fromEntries(header.map((h, i) => [h, values[i] ?? '']));
  });
  return {
    ...result,
    delimiter,
    columns: header,
    rows: allRows.slice(0, 5),
    allRows,
    parserStatus: 'previewed',
    truncated: lines.length - 1 > MAX_LOCAL_ROWS,
  };
}

export default function BillingImportCenter({
  organizationId = '',
  unitId = '',
  competence = '',
  sources = [],
  profiles = [],
  imports = [],
  onChanged,
}) {
  const [sourceSystemId, setSourceSystemId] = useState('');
  const [importType, setImportType] = useState('regulation');
  const [file, setFile] = useState(null);
  const [analysis, setAnalysis] = useState({
    format: 'other',
    delimiter: '',
    columns: [],
    rows: [],
    allRows: [],
    parserStatus: 'not_analyzed',
    truncated: false,
  });
  const [mapping, setMapping] = useState({});
  const [profileId, setProfileId] = useState('');
  const [profileName, setProfileName] = useState('');
  const [registeredJobId, setRegisteredJobId] = useState('');
  const [validation, setValidation] = useState(null);
  const [commitResult, setCommitResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const availableSources = useMemo(() => sources.filter((s) => s.status !== 'inactive'), [sources]);
  const matchingProfiles = useMemo(
    () =>
      profiles.filter(
        (p) =>
          p.source_system_id === sourceSystemId &&
          p.import_type === importType &&
          p.status !== 'inactive',
      ),
    [profiles, sourceSystemId, importType],
  );
  const canonical = SUS_CANONICAL_FIELDS[importType] || [];

  useEffect(() => {
    if (!sourceSystemId && availableSources[0]) setSourceSystemId(availableSources[0].id);
  }, [availableSources, sourceSystemId]);
  useEffect(() => {
    const source = availableSources.find((s) => s.id === sourceSystemId);
    const code = String(source?.code || '').toUpperCase();
    if (code.includes('SIGTAP') || code.includes('CNES')) setImportType('reference');
  }, [sourceSystemId, availableSources]);
  useEffect(() => {
    if (!profileId) return;
    const p = matchingProfiles.find((x) => x.id === profileId);
    if (p) {
      setMapping(p.field_mapping || {});
      setProfileName(p.name || '');
    }
  }, [profileId, matchingProfiles]);
  useEffect(() => {
    if (analysis.columns.length && !profileId)
      setMapping(guessMapping(analysis.columns, importType));
  }, [importType, analysis.columns, profileId]);

  const resetProcessing = () => {
    setRegisteredJobId('');
    setValidation(null);
    setCommitResult(null);
  };
  const chooseFile = async (selected) => {
    setFile(selected || null);
    setError('');
    setNotice('');
    setProfileId('');
    setProfileName('');
    resetProcessing();
    if (!selected) {
      setAnalysis({
        format: 'other',
        delimiter: '',
        columns: [],
        rows: [],
        allRows: [],
        parserStatus: 'not_analyzed',
        truncated: false,
      });
      setMapping({});
      return;
    }
    try {
      const result = await analyzeFile(selected);
      setAnalysis(result);
      setMapping(guessMapping(result.columns, importType));
      if (result.parserStatus === 'unsupported')
        setNotice(
          'O arquivo será armazenado de forma privada. Este formato binário ainda precisa de um adaptador específico para leitura automática.',
        );
    } catch (err) {
      setError(`Não foi possível pré-analisar o arquivo: ${err.message || 'formato inválido'}`);
    }
  };

  const run = async (fn) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      return await fn();
    } catch (err) {
      setError(err.message || 'Não foi possível concluir a operação.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const registerAndValidate = async () => {
    if (!file || !sourceSystemId) {
      setError('Selecione o sistema de origem e o arquivo.');
      return;
    }
    await run(async () => {
      const uploaded = await uploadPrivateBillingFile(file);
      let savedProfile = null;
      if (profileName.trim() && analysis.columns.length) {
        savedProfile = await saveBillingImportProfile({
          organizationId,
          sourceSystemId,
          profileId,
          name: profileName.trim(),
          importType,
          fileFormat: analysis.format,
          delimiter: analysis.delimiter,
          fieldMapping: mapping,
          requiredFields: Object.keys(mapping),
          notes: 'Perfil criado na Central de Arquivos do Faturamento SUS.',
        });
      }
      const parserStatus =
        analysis.parserStatus === 'previewed' && Object.keys(mapping).length
          ? 'mapped'
          : analysis.parserStatus;
      const registered = await registerBillingImport({
        organizationId,
        unitId,
        sourceSystemId,
        profileId: savedProfile?.profile?.id || profileId,
        competence,
        importType,
        fileName: uploaded.file_name,
        fileUri: uploaded.file_uri,
        fileFormat: analysis.format,
        parserStatus,
        detectedColumns: analysis.columns,
        previewRows: [],
        fieldMapping: mapping,
      });
      const jobId = registered?.import_job?.id;
      setRegisteredJobId(jobId || '');
      if (jobId && analysis.allRows.length) {
        const result = await validateBillingImportRows({ jobId, rows: analysis.allRows, mapping });
        setValidation(result);
        setNotice(
          `Arquivo registrado e validado: ${result.accepted || 0} linha(s) apta(s), ${result.rejected || 0} com pendência(s).`,
        );
      } else {
        setNotice(
          'Arquivo recebido em armazenamento privado e registrado para homologação. O formato ainda não possui leitura automática nesta etapa.',
        );
      }
      onChanged?.();
    });
  };

  const commit = async () => {
    if (!registeredJobId || !analysis.allRows.length) return;
    await run(async () => {
      const result = await commitBillingImportRows({
        jobId: registeredJobId,
        rows: analysis.allRows,
        mapping,
      });
      setCommitResult(result);
      setNotice(
        `Importação concluída: ${result.accepted || 0} importado(s), ${result.rejected || 0} rejeitado(s), ${result.duplicates || 0} duplicado(s).`,
      );
      onChanged?.();
    });
  };

  return (
    <section className="rounded-2xl border bg-card p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-primary/8 p-2.5 text-primary">
          <FileUp className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h3 className="font-heading font-semibold">Central de arquivos e “discos”</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            Receba arquivos dos sistemas atuais, identifique colunas, valide pacientes/atendimentos
            e importe gradualmente Regulação, autorizações, produção e retornos para o ETHRA.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-destructive/25 bg-destructive/5 p-3 text-sm text-destructive">
          {error}
        </div>
      )}
      {notice && (
        <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-5">
          {notice}
        </div>
      )}

      <div className="mt-5 grid gap-3 lg:grid-cols-4">
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Origem
          <select
            value={sourceSystemId}
            onChange={(e) => {
              setSourceSystemId(e.target.value);
              setProfileId('');
              resetProcessing();
            }}
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm font-normal normal-case tracking-normal"
          >
            <option value="">Selecione</option>
            {availableSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Tipo
          <select
            value={importType}
            onChange={(e) => {
              setImportType(e.target.value);
              setProfileId('');
              resetProcessing();
            }}
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm font-normal normal-case tracking-normal"
          >
            {Object.entries(SUS_IMPORT_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Perfil conhecido
          <select
            value={profileId}
            onChange={(e) => {
              setProfileId(e.target.value);
              resetProcessing();
            }}
            className="mt-1 h-10 w-full rounded-md border bg-background px-3 text-sm font-normal normal-case tracking-normal"
          >
            <option value="">Mapeamento novo</option>
            {matchingProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Arquivo
          <input
            type="file"
            accept=".csv,.txt,.xml,.json,.xlsx,.xls,.dbf,.zip"
            onChange={(e) => chooseFile(e.target.files?.[0] || null)}
            className="mt-1 block w-full rounded-md border bg-background px-2 py-1.5 text-xs font-normal normal-case tracking-normal"
          />
        </label>
      </div>

      {file && (
        <div className="mt-4 rounded-xl border bg-muted/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="break-words text-sm font-semibold">{file.name}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Formato {SUS_FILE_FORMAT_LABELS[analysis.format] || analysis.format} •{' '}
                {analysis.columns.length
                  ? `${analysis.columns.length} coluna(s) • ${analysis.allRows.length} linha(s) carregada(s)`
                  : 'sem prévia estruturada'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border bg-background px-2.5 py-1 text-[10px] font-semibold">
              <ShieldCheck className="h-3 w-3" />
              arquivo privado
            </span>
          </div>
          {analysis.truncated && (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
              Esta fase processa até {MAX_LOCAL_ROWS} linhas por arquivo. O arquivo integral
              permanece armazenado para o adaptador definitivo.
            </div>
          )}

          {analysis.columns.length > 0 && (
            <>
              <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {canonical.map(([target, label]) => (
                  <label key={target} className="text-xs font-medium">
                    {label}
                    <select
                      value={mapping[target] || ''}
                      onChange={(e) => {
                        setMapping((m) => ({ ...m, [target]: e.target.value }));
                        resetProcessing();
                      }}
                      className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      <option value="">Não mapear</option>
                      {analysis.columns.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <div className="mt-4 overflow-x-auto rounded-lg border">
                <table className="min-w-[720px] w-full text-xs">
                  <thead className="bg-muted/40">
                    <tr>
                      {analysis.columns.slice(0, 8).map((c) => (
                        <th key={c} className="px-2 py-2 text-left font-semibold">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {analysis.rows.slice(0, 4).map((row, i) => (
                      <tr key={i} className="border-t">
                        {analysis.columns.slice(0, 8).map((c) => (
                          <td key={c} className="max-w-[180px] truncate px-2 py-2">
                            {row[c]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] leading-4 text-muted-foreground">
                A prévia permanece somente no navegador. No banco são gravados o arquivo privado, o
                mapeamento e o resultado da validação — não uma cópia das linhas de exemplo.
              </p>
            </>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
            <input
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder="Nome do perfil para reaproveitar este mapeamento (opcional)"
              className="h-10 rounded-md border bg-background px-3 text-sm"
            />
            <Button
              disabled={busy || !sourceSystemId || Boolean(registeredJobId)}
              onClick={registerAndValidate}
            >
              {busy ? (
                'Processando...'
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  Registrar e validar
                </>
              )}
            </Button>
          </div>

          {validation && (
            <div className="mt-4 rounded-xl border bg-background p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      {validation.accepted || 0} apta(s)
                    </span>
                    {(validation.rejected || 0) > 0 && (
                      <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-700">
                        <TriangleAlert className="h-4 w-4" />
                        {validation.rejected} com pendência
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Linhas inválidas serão rejeitadas sem criação de paciente automática. O
                    importador só conecta registros a pacientes/atendimentos já existentes.
                  </p>
                </div>
                <Button
                  disabled={busy || !validation.accepted || Boolean(commitResult)}
                  onClick={commit}
                >
                  <Play className="mr-2 h-4 w-4" />
                  Importar registros aptos
                </Button>
              </div>
              {validation.sample_issues?.length > 0 && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {validation.sample_issues.slice(0, 8).map((item) => (
                    <div
                      key={item.row_number}
                      className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900"
                    >
                      <strong>Linha {item.row_number}</strong>
                      <span className="mt-1 block break-words">{item.issue_codes.join(' • ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="mt-5">
        <div className="flex items-center gap-2">
          <FileSearch className="h-4 w-4 text-primary" />
          <p className="text-sm font-semibold">Últimos arquivos recebidos</p>
        </div>
        <div className="mt-2 grid gap-2">
          {imports.slice(0, 6).map((job) => (
            <div
              key={job.id}
              className="flex flex-col gap-2 rounded-lg border px-3 py-2.5 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <p className="break-words text-xs font-semibold">
                  {job.file_name || 'Arquivo sem nome'}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {SUS_IMPORT_TYPE_LABELS[job.import_type] || job.import_type} •{' '}
                  {job.competence || 'sem competência'} •{' '}
                  {SUS_FILE_FORMAT_LABELS[job.file_format] ||
                    job.file_format ||
                    'formato não identificado'}
                </p>
                {job.summary && (
                  <p className="mt-1 text-[11px] leading-4 text-muted-foreground">{job.summary}</p>
                )}
              </div>
              <StatusBadge className="self-start rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:self-center">
                {SUS_IMPORT_STATUS_LABELS[job.status] || job.status}
              </StatusBadge>
            </div>
          ))}
          {imports.length === 0 && (
            <div className="rounded-lg border border-dashed p-5 text-center text-xs text-muted-foreground">
              Nenhum arquivo externo registrado ainda.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
