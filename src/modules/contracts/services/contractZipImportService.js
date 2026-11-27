import JSZip from 'jszip';
import { ethraData } from '@/platform/data';
import { uploadPrivatePdf } from '@/lib/privateFiles';

const MAX_PDF_SIZE = 20 * 1024 * 1024;
const normalize = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/#U00[a-fA-F0-9]{2,4}/g, ' ')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

const contractKey = (value) => {
  const match = String(value || '').match(/\b(\d{3})\s*[-/]\s*(\d{4})\b/);
  if (match) return `${match[1]}/${match[2]}`;
  const wareline = String(value || '').match(/\b(\d{4})\s*[/\\]\s*(\d{5})\s*-\s*(\d)\b/);
  if (wareline) return `${wareline[1]}/${wareline[2]}-${wareline[3]}`;
  return '';
};

const isPdf = (name) => /\.pdf$/i.test(name || '');
const basename = (path) =>
  String(path || '')
    .split('/')
    .pop() || '';

const isContractLike = (path) => {
  const n = normalize(path);
  return (
    n.includes('contrato') ||
    n.includes('termo aditivo') ||
    n.includes('aditivo') ||
    n.includes('apostilamento') ||
    n.includes('distrato') ||
    n.includes('cnd') ||
    n.includes('fgts') ||
    n.includes('cartao cnpj') ||
    n.includes('parecer') ||
    n.includes('solicitacao') ||
    n.includes('crm') ||
    n.includes('diploma') ||
    n.includes('documento') ||
    n.includes('certidao') ||
    n.includes('rqe')
  );
};

const documentType = (path, contract) => {
  const n = normalize(path);
  const file = normalize(basename(path));
  const key = contractKey(path);
  const isAddendum =
    n.includes('termo aditivo') ||
    n.includes('aditivo') ||
    /\b\d+\s*t\s*a\b/.test(n) ||
    n.includes('apostilamento');
  const isDistrato = n.includes('distrato') || n.includes('rescisao');
  if (isAddendum || isDistrato) return 'supporting_document';
  if (key && key === contractKey(contract.contract_number) && !isAddendum) {
    const noisy = [
      'cnd',
      'fgts',
      'cartao cnpj',
      'parecer',
      'solicitacao',
      'crm',
      'diploma',
      'documento',
      'certidao',
      'rqe',
    ];
    if (!noisy.some((term) => file.includes(term))) return 'signed_contract';
  }
  return 'supporting_document';
};

const documentLabel = (path, type) => {
  const name = basename(path).replace(/\.pdf$/i, '');
  if (type === 'signed_contract') return 'Contrato / instrumento principal';
  const n = normalize(name);
  if (n.includes('termo aditivo') || n.includes('aditivo')) return 'Termo aditivo';
  if (n.includes('apostilamento')) return 'Apostilamento';
  if (n.includes('distrato')) return 'Distrato / rescisão';
  if (n.includes('cnd')) return 'Certidão negativa';
  if (n.includes('fgts')) return 'Regularidade FGTS';
  if (n.includes('cartao cnpj')) return 'Cartão CNPJ';
  if (n.includes('parecer')) return 'Parecer';
  if (n.includes('solicitacao')) return 'Solicitação';
  if (n.includes('crm')) return 'Documento profissional / CRM';
  if (n.includes('rqe')) return 'Registro de qualificação / RQE';
  if (n.includes('diploma')) return 'Diploma / formação';
  if (n.includes('certidao')) return 'Certidão';
  return name || 'Documento contratual';
};

function supplierScore(path, contract) {
  const p = normalize(path);
  const supplier = normalize(contract.supplier_name);
  if (!supplier) return 0;
  const tokens = supplier
    .split(' ')
    .filter(
      (token) =>
        token.length >= 4 &&
        !['ltda', 'eireli', 'servicos', 'medicos', 'medica', 'instituto', 'clinica'].includes(
          token,
        ),
    );
  if (!tokens.length) return 0;
  return tokens.filter((token) => p.includes(token)).length / tokens.length;
}

function matchContract(path, contracts) {
  const key = contractKey(path);
  if (key) {
    const exact = contracts.filter((contract) => contractKey(contract.contract_number) === key);
    if (exact.length === 1) return { contract: exact[0], reason: `número ${key}` };
    if (exact.length > 1) {
      const ranked = exact
        .map((contract) => ({ contract, score: supplierScore(path, contract) }))
        .sort((a, b) => b.score - a.score);
      if (ranked[0]?.score > ranked[1]?.score && ranked[0].score >= 0.34)
        return { contract: ranked[0].contract, reason: `número ${key} + fornecedor` };
      return { ambiguous: exact, reason: `número ${key} aparece em mais de um contrato` };
    }
  }

  const ranked = contracts
    .map((contract) => ({ contract, score: supplierScore(path, contract) }))
    .filter((row) => row.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  if (ranked.length === 1 || (ranked[0] && ranked[0].score > (ranked[1]?.score || 0) + 0.2))
    return { contract: ranked[0].contract, reason: 'fornecedor' };
  if (ranked.length > 1)
    return { ambiguous: ranked.map((row) => row.contract), reason: 'fornecedor ambíguo' };
  return { reason: 'sem correspondência' };
}

export async function analyzeContractZip(file, contracts) {
  if (!file) throw new Error('Selecione o arquivo ZIP dos contratos.');
  if (!/\.zip$/i.test(file.name || '')) throw new Error('Envie o ZIP da pasta de contratos.');
  const zip = await JSZip.loadAsync(file);
  const rows = [];
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !isPdf(path) || !isContractLike(path)) continue;
    const match = matchContract(path, contracts);
    rows.push({
      path,
      fileName: basename(path),
      size: null,
      entry,
      contract: match.contract || null,
      ambiguous: match.ambiguous || [],
      reason: match.reason,
    });
  }
  return rows;
}

export async function importContractZip({ file, contracts, user, onProgress }) {
  const analysis = await analyzeContractZip(file, contracts);
  const existing = await ethraData.ContractDocument.list();
  const existingKey = new Set(
    existing.map(
      (document) => `${document.contract_id}::${String(document.file_name || '').toLowerCase()}`,
    ),
  );
  const report = { imported: [], skipped: [], ambiguous: [], errors: [] };
  const matched = analysis.filter((row) => row.contract);
  let current = 0;

  for (const row of analysis) {
    if (!row.contract) {
      if (row.ambiguous?.length) report.ambiguous.push(row);
      else report.skipped.push({ ...row, reason: row.reason || 'sem contrato correspondente' });
      continue;
    }
    current += 1;
    onProgress?.({
      current,
      total: matched.length,
      fileName: row.fileName,
      contract: row.contract,
    });
    try {
      const dedupe = `${row.contract.id}::${row.fileName.toLowerCase()}`;
      if (existingKey.has(dedupe)) {
        report.skipped.push({ ...row, reason: 'já anexado neste contrato' });
        continue;
      }
      const blob = await row.entry.async('blob');
      if (blob.size > MAX_PDF_SIZE) {
        report.skipped.push({ ...row, reason: 'PDF acima de 20 MB' });
        continue;
      }
      const pdf = new File([blob], row.fileName, { type: 'application/pdf' });
      const stored = await uploadPrivatePdf(pdf);
      const type = documentType(row.path, row.contract);
      const created = await ethraData.ContractDocument.create({
        organization_id: row.contract.organization_id,
        unit_id: row.contract.unit_id,
        contract_id: row.contract.id,
        process_id: row.contract.process_id || '',
        document_type: type,
        document_name: documentLabel(row.path, type),
        file_uri: stored.file_uri,
        file_name: stored.file_name,
        uploaded_by_id: user.id,
        uploaded_by_name: user.full_name || user.email,
        uploaded_at: new Date().toISOString(),
        status: 'active',
        notes: `Importado automaticamente do ZIP: ${row.path}`,
      });
      existingKey.add(dedupe);
      report.imported.push({ ...row, document: created, documentType: type });
    } catch (error) {
      report.errors.push({ ...row, error: error?.message || 'Falha ao importar PDF.' });
    }
  }
  return report;
}
