import { ethraRuntime } from '@/platform/runtime';

const MAX_FILE_SIZE = 20 * 1024 * 1024;

// The extension/type reported by the browser is not proof: check the PDF signature.
export async function assertRealPdf(file) {
  if (typeof file?.slice !== 'function') return;
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const signature = String.fromCharCode(...head);
  if (signature !== '%PDF-')
    throw new Error('O arquivo não é um PDF válido (conteúdo não corresponde à extensão).');
}

export async function uploadPrivatePdf(file) {
  if (!file) throw new Error('Selecione um arquivo PDF.');
  const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
  if (!isPdf) throw new Error('Apenas arquivos PDF são permitidos.');
  if (file.size > MAX_FILE_SIZE) throw new Error('O PDF deve possuir no máximo 20 MB.');
  await assertRealPdf(file);
  const { file_uri } = await ethraRuntime.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error('Não foi possível armazenar o arquivo.');
  return { file_uri, file_name: file.name, mime_type: file.type || 'application/pdf' };
}

export async function uploadPrivateDocument(file, { allowSpreadsheet = false } = {}) {
  if (!file) throw new Error('Selecione um arquivo.');
  const name = file.name?.toLowerCase() || '';
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isSpreadsheet =
    allowSpreadsheet &&
    (name.endsWith('.xlsx') ||
      name.endsWith('.xls') ||
      name.endsWith('.csv') ||
      file.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' ||
      file.type === 'application/vnd.ms-excel' ||
      file.type === 'text/csv');
  if (!isPdf && !isSpreadsheet)
    throw new Error(allowSpreadsheet ? 'Envie PDF, XLSX, XLS ou CSV.' : 'Apenas PDF é permitido.');
  if (file.size > MAX_FILE_SIZE) throw new Error('O arquivo deve possuir no máximo 20 MB.');
  const { file_uri } = await ethraRuntime.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error('Não foi possível armazenar o arquivo.');
  return { file_uri, file_name: file.name, mime_type: file.type || 'application/octet-stream' };
}

export async function uploadPrivateFiscalFile(file, { kind = 'document' } = {}) {
  if (!file) throw new Error('Selecione o arquivo fiscal.');
  const name = file.name?.toLowerCase() || '';
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  const isXml =
    file.type === 'application/xml' || file.type === 'text/xml' || name.endsWith('.xml');
  if (!isPdf && !isXml) throw new Error('Envie o DANFE em PDF ou o XML da NF-e.');
  if (kind === 'pdf' && !isPdf) throw new Error('O DANFE deve ser enviado em PDF.');
  if (kind === 'xml' && !isXml) throw new Error('O arquivo fiscal deve ser um XML da NF-e.');
  if (file.size > MAX_FILE_SIZE) throw new Error('O arquivo deve possuir no máximo 20 MB.');
  const { file_uri } = await ethraRuntime.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error('Não foi possível armazenar o arquivo fiscal.');
  return { file_uri, file_name: file.name, mime_type: file.type || 'application/octet-stream' };
}

export async function uploadPrivateBillingFile(file) {
  if (!file) throw new Error('Selecione um arquivo de faturamento.');
  const name = file.name?.toLowerCase() || '';
  const allowed = ['.csv', '.txt', '.xml', '.json', '.xlsx', '.xls', '.dbf', '.zip'];
  if (!allowed.some((ext) => name.endsWith(ext)))
    throw new Error('Envie CSV, TXT, XML, JSON, XLSX, XLS, DBF ou ZIP.');
  if (file.size > MAX_FILE_SIZE) throw new Error('O arquivo deve possuir no máximo 20 MB.');
  const { file_uri } = await ethraRuntime.integrations.Core.UploadPrivateFile({ file });
  if (!file_uri) throw new Error('Não foi possível armazenar o arquivo.');
  return { file_uri, file_name: file.name, mime_type: file.type || 'application/octet-stream' };
}

export async function createPrivateFileUrl(fileUri, expiresIn = 3600) {
  if (!fileUri) throw new Error('Arquivo não disponível.');
  if (/^https?:\/\//i.test(fileUri)) return fileUri;
  const { signed_url } = await ethraRuntime.integrations.Core.CreateFileSignedUrl({
    file_uri: fileUri,
    expires_in: expiresIn,
  });
  if (!signed_url) throw new Error('Não foi possível gerar o acesso temporário ao arquivo.');
  return signed_url;
}

export async function openPrivateFile(fileUri) {
  const url = await createPrivateFileUrl(fileUri);
  window.open(url, '_blank', 'noopener,noreferrer');
}
