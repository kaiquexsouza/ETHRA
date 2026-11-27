export const OFFICIAL_CLINICAL_TARGET = Object.freeze({
  category: 'PEP',
  modality: 'Clínica/Ambulatório',
  maturityTarget: 3,
  securityTarget: 'NGS2',
  fhirVersion: '4.0.1',
  stateInteropProfile: 'SES-GO Core / Segurança',
  nationalInteropProfile: 'RNDS',
});

const gateCatalog = [
  {
    id: 'longitudinal-record',
    label: 'Prontuário longitudinal por paciente e episódio',
    status: 'internal_review',
    blocking: true,
    evidence: 'Cadastro do paciente, episódios e registros integrados à visão longitudinal',
  },
  {
    id: 'signed-record-immutability',
    label: 'Registro assinado imutável; correção por adendo/inativação auditada',
    status: 'internal_review',
    blocking: true,
    evidence: 'Versões de registro, trilha de eventos e identificação da sessão do autor',
  },
  {
    id: 'retroactive-record',
    label: 'Registro retroativo com data real do evento e justificativa',
    status: 'internal_review',
    blocking: true,
    evidence: 'Campos de data do evento, indicação de retroatividade e justificativa',
  },
  {
    id: 'access-audit',
    label: 'Auditoria de leitura, escrita e acesso excepcional',
    status: 'internal_review',
    blocking: true,
    evidence:
      'Estruturas de auditoria e de acesso excepcional existentes; validação integral pendente',
  },
  {
    id: 'clinical-professional-context',
    label: 'Identificação histórica do profissional, CBO, PJ e contrato',
    status: 'internal_review',
    blocking: true,
    evidence: 'Vínculo e identificação profissional preservados no registro',
  },
  {
    id: 'nursing-process',
    label: 'Processo de Enfermagem e atribuições profissionais',
    status: 'internal_review',
    blocking: true,
    evidence:
      'Tipos estruturados de avaliação, diagnóstico, planejamento, implementação e evolução',
  },
  {
    id: 'retention-legal-hold',
    label: 'Retenção clínica, legal hold e descarte governado',
    status: 'internal_review',
    blocking: true,
    evidence: 'Política de retenção configurável e restrições de exclusão clínica existentes',
  },
  {
    id: 'incident-response',
    label: 'Resposta a incidente LGPD/ANPD e rastreabilidade',
    status: 'internal_review',
    blocking: true,
    evidence: 'Cadastro de incidentes, serviço de privacidade e trilha de auditoria existentes',
  },
  {
    id: 'fhir-ready',
    label: 'Interoperabilidade FHIR, RNDS e SES-GO',
    status: 'internal_review',
    blocking: true,
    evidence:
      'Documento FHIR R4 validado estruturalmente no servidor; perfis oficiais e transmissão ainda não homologados',
  },
  {
    id: 'icp-brasil-professional',
    label: 'Certificados ICP-Brasil individuais dos profissionais',
    status: 'external_paid',
    blocking: true,
    evidence: 'Depende de aquisição/emissão de certificado e política institucional',
  },
  {
    id: 'qualified-signature-provider',
    label: 'Assinatura digital e validação de certificados',
    status: 'external_paid',
    blocking: true,
    evidence:
      'Assinatura atual identifica a sessão; integração criptográfica e validação ainda pendentes',
  },
  {
    id: 'sbis-audit',
    label: 'Avaliação e certificação S-RES no escopo escolhido',
    status: 'external_paid',
    blocking: false,
    evidence: 'Processo externo de certificação e auditoria',
  },
  {
    id: 'ses-go-credentialing',
    label: 'Credenciamento do estabelecimento e certificado institucional na SES-GO',
    status: 'external_credentialing',
    blocking: true,
    evidence:
      'Exige processo externo junto à SES-GO e certificado ICP-Brasil do estabelecimento/responsável',
  },
  {
    id: 'rnds-credentialing',
    label: 'Homologação/credenciamento RNDS e autorização de produção',
    status: 'external_credentialing',
    blocking: true,
    evidence: 'Exige processo externo do SUS/RNDS',
  },
  {
    id: 'institutional-governance',
    label: 'Revisão de prontuários, política institucional e aceite da unidade',
    status: 'institutional',
    blocking: true,
    evidence: 'Aceite formal, políticas e procedimentos da instituição ainda não comprovados',
  },
];

const gateway = 'base44/functions/clinicalGateway/entry.ts';
const localEvidence = {
  'longitudinal-record': {
    testRefs: [
      'tests/clinical-longitudinal.test.mjs',
      'tests/clinical-gateway-enterprise.test.mjs',
    ],
    nextStep:
      'Validar isolamento entre unidades e continuidade do registro com os profissionais responsáveis.',
  },
  'signed-record-immutability': {
    evidenceRefs: ['base44/functions/clinicalGateway/integrity.ts', gateway],
    testRefs: [
      'tests/clinical-gateway-enterprise.test.mjs',
      'tests/clinical-record-integrity.test.mjs',
      'tests/audit-ledger-protocol.test.mjs',
    ],
    nextStep:
      'Verificação de integridade no Histórico cobre conteúdo, assinatura, livro de auditoria, vínculo de adendos e inativações (inclusive inativação sem assinatura e reversão silenciosa); livro gravado por protocolo sem bifurcação em todos os gateways. Falta: assinatura qualificada ICP-Brasil sobre o mesmo SHA-256.',
  },
  'retroactive-record': {
    testRefs: ['tests/clinical-record-integrity.test.mjs'],
    nextStep:
      'Datas, justificativa obrigatória, preservação do momento real e detecção de alteração testadas. Falta a impressão/cópia do registro retroativo.',
  },
  'access-audit': {
    evidenceRefs: [
      'base44/functions/clinicalGateway/entry.ts',
      'base44/functions/privacyGateway/entry.ts',
      'src/modules/privacy/components/ClinicalAccessAuditPanel.jsx',
    ],
    testRefs: [
      'tests/clinical-gateway-enterprise.test.mjs',
      'tests/clinical-record-integrity.test.mjs',
      'tests/clinical-retention.test.mjs',
    ],
    nextStep:
      'Trilha de acessos consultável pelo Encarregado (a própria consulta é registrada) e revisão obrigatória de acesso excepcional, assinada, sem autorrevisão. Falta: prazo institucional para revisão, alerta de pendências e relatório ao titular.',
  },
  'clinical-professional-context': {
    testRefs: [
      'tests/clinical-professional-context.test.mjs',
      'tests/clinical-gateway-enterprise.test.mjs',
    ],
    nextStep: 'Homologar vínculos, especialidades e responsabilidades com a equipe da unidade.',
  },
  'nursing-process': {
    evidenceRefs: [
      'base44/functions/clinicalGateway/nursingProcess.ts',
      'src/modules/clinical/components/NursingProcessPanel.jsx',
    ],
    testRefs: [
      'tests/clinical-gateway-enterprise.test.mjs',
      'tests/clinical-nursing-process.test.mjs',
    ],
    nextStep:
      'Validar com a Responsabilidade Técnica de Enfermagem as etapas privativas, o intervalo de evolução e o sistema de linguagem padronizada (CIPE/NANDA-I exigem licença ou adoção institucional).',
  },
  'retention-legal-hold': {
    evidenceRefs: [
      'base44/entities/DataRetentionPolicy.jsonc',
      'base44/functions/privacyGateway/entry.ts',
      'src/modules/privacy/components/ClinicalRetentionPanel.jsx',
    ],
    testRefs: ['tests/clinical-retention.test.mjs'],
    nextStep:
      'Guarda mínima de 20 anos por registro, guarda legal assinada por paciente, registros sob guarda fora de qualquer descarte e ausência de exclusão por usuário testadas. Falta: aprovar a política institucional, rito da comissão de revisão para descarte e teste de recuperação de backup.',
  },
  'incident-response': {
    evidenceRefs: [
      'base44/entities/SecurityIncident.jsonc',
      'base44/functions/privacyGateway/incidentLifecycle.ts',
      'src/modules/privacy/components/IncidentResponsePanel.jsx',
    ],
    testRefs: ['tests/privacy-incident-response.test.mjs'],
    nextStep:
      'Aprovar o plano de resposta a incidentes com o Encarregado e o jurídico (papéis, canal oficial da ANPD e modelo de comunicação aos titulares).',
  },
  'fhir-ready': {
    evidenceRefs: ['base44/functions/clinicalGateway/fhirDocument.ts', gateway],
    testRefs: ['tests/clinical-fhir-document.test.mjs'],
    nextStep:
      'Documento FHIR R4 por atendimento com identificadores e perfis SES-GO Core 1.1.0 (rascunho) quando os dados atendem. Falta: validar no validador oficial HL7 com o pacote br.go.ses.core, confirmar com a SES-GO o cenário e a versão, e escolher o modelo RNDS aplicável (RAC, SA ou outro) após o credenciamento.',
  },
  'qualified-signature-provider': {
    evidenceRefs: [
      'base44/functions/clinicalGateway/signatureProviders.ts',
      'base44/functions/clinicalGateway/integrity.ts',
    ],
    testRefs: ['tests/clinical-record-integrity.test.mjs'],
    nextStep:
      'Fluxo de assinatura com certificado sobre o SHA-256 do registro implementado e verificável, com provedor simulado (demonstração). Falta: contratar prestador ICP-Brasil em nuvem, implementar o adaptador (autorização do profissional, CMS/CAdES) e validar cadeia, revogação e carimbo de tempo.',
  },
};
const externalNextSteps = {
  'icp-brasil-professional':
    'Confirmar a política e disponibilizar certificados válidos no ambiente seguro.',
  'sbis-audit': 'Definir o escopo aplicável de avaliação; não há certificado S-RES comprovado.',
  'ses-go-credentialing':
    'Confirmar com a SES-GO o cenário, a versão do guia e o processo de credenciamento.',
  'rnds-credentialing':
    'Solicitar acesso de homologação, executar testes e obter autorização de produção separada.',
  'institutional-governance':
    'Registrar responsáveis, políticas, capacitação e aceite formal da unidade.',
};

export const CLINICAL_READINESS_REVIEW = Object.freeze({
  version: 2,
  reviewedAt: '2026-09-24',
  document: 'docs/ETHRA_PEP_SUS_SESGO_READINESS_2026-09-24.md',
  stage: 'local_preparation',
  stageLabel: 'Preparação local',
});

// A catalog entry is evidence of work to review, never a certification or runtime permission.
export const OFFICIAL_CLINICAL_GATES = Object.freeze(
  gateCatalog.map((item) => {
    const local = localEvidence[item.id];
    return Object.freeze({
      ...item,
      area: local ? 'internal' : 'external',
      status: local ? (local.testRefs?.length ? 'local_partial' : 'internal_review') : item.status,
      verification: /** @type {'pending' | 'verified'} */ ('pending'),
      evidenceRefs: Object.freeze(local?.evidenceRefs || (local ? [gateway] : [])),
      testRefs: Object.freeze(local?.testRefs || []),
      nextStep: local?.nextStep || externalNextSteps[item.id],
    });
  }),
);

export const PAPERLESS_MODE = Object.freeze({
  enabled: false,
  reason:
    'Faltam validações internas, comprovações externas e aceite institucional. Não há autorização de operação paperless.',
});

export function clinicalOfficialReadiness() {
  const blocking = OFFICIAL_CLINICAL_GATES.filter((item) => item.blocking);
  const pending = blocking.filter((item) => item.verification !== 'verified');
  const internalBlockers = pending.filter((item) => item.area === 'internal');
  const externalBlockers = pending.filter((item) => item.area === 'external');
  return {
    target: OFFICIAL_CLINICAL_TARGET,
    review: CLINICAL_READINESS_REVIEW,
    totalBlocking: blocking.length,
    completedBlocking: blocking.length - pending.length,
    internalBlockers,
    externalBlockers,
    optionalReviews: OFFICIAL_CLINICAL_GATES.filter((item) => !item.blocking),
    softwareReady:
      blocking.some((item) => item.area === 'internal') && internalBlockers.length === 0,
    // No administrative switch or local test can stand in for an external authorization.
    readyToStartHomologation: false,
    homologated: false,
    productionAuthorized: false,
    paperlessEligible: PAPERLESS_MODE.enabled && pending.length === 0,
  };
}
