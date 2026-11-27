// Qualified signature providers for clinical records. A provider signs the record's payload
// SHA-256 (the same value the integrity verification recomputes), so the qualified signature
// is an extra layer over the session signature, never a replacement of the content hash.
//
// Brazilian cloud signing services (PSC: BirdID, VIDaaS, SafeID, NeoID...) follow the same
// shape: the professional authorizes the use of their ICP-Brasil certificate held in a cloud
// HSM, the server sends a hash and receives a CMS/CAdES signature plus the certificate.
// Only `simulated` is implemented here; it is enabled solely in demonstration mode and never
// counts as a qualified (ICP-Brasil) signature.

export type SignedHash = {
  signature_value: string; // base64
  signature_algorithm: string;
  public_key_jwk?: any; // simulated provider only (real providers return a certificate chain)
  cms_base64?: string; // real providers: detached CMS/CAdES over the hash
  standard: string;
  reference: string; // provider transaction id
  certificate: {
    subject: string;
    issuer: string;
    serial: string;
    valid_from: string;
    valid_to: string;
  };
};

export type SignatureProvider = {
  id: string;
  label: string;
  assurance: 'simulated' | 'qualified';
  notice: string;
  available: () => boolean;
  unavailableReason: string;
  sign: (input: { hashHex: string; user: any }) => Promise<SignedHash>;
  verify: (signed: any, hashHex: string) => Promise<{ ok: boolean; detail: string }>;
};

const env = (key: string) =>
  String(
    (globalThis as any).Deno?.env?.get?.(key) ?? (globalThis as any).process?.env?.[key] ?? '',
  );
const toBase64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
const encoder = new TextEncoder();
const RSA = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

const simulated: SignatureProvider = {
  id: 'simulated',
  label: 'Certificado simulado (demonstração)',
  assurance: 'simulated',
  notice:
    'Assinatura criptográfica real com certificado SIMULADO: demonstra o fluxo, não tem validade jurídica nem cadeia ICP-Brasil.',
  available: () => env('ETHRA_DEMO_MODE') === '1',
  unavailableReason: 'O certificado simulado só existe no modo demonstração.',
  async sign({ hashHex, user }) {
    // A fresh key per signature: only the public key is kept, so nothing can sign again later.
    const keys = await crypto.subtle.generateKey(
      { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
      true,
      ['sign', 'verify'],
    );
    const signature = await crypto.subtle.sign(RSA.name, keys.privateKey, encoder.encode(hashHex));
    const now = new Date();
    const validTo = new Date(now.getTime() + 365 * 86400000);
    const serial = crypto.randomUUID().replace(/-/g, '').slice(0, 16).toUpperCase();
    return {
      signature_value: toBase64(signature),
      signature_algorithm: 'RSASSA-PKCS1-v1_5/SHA-256',
      public_key_jwk: await crypto.subtle.exportKey('jwk', keys.publicKey),
      standard: 'ETHRA-SIMULATED-1',
      reference: `SIM-${serial}`,
      certificate: {
        subject: `CN=${user.full_name || user.email || user.id} (SIMULADO), O=ETHRA Demonstração`,
        issuer: 'AC SIMULADA ETHRA — sem validade ICP-Brasil',
        serial,
        valid_from: now.toISOString(),
        valid_to: validTo.toISOString(),
      },
    };
  },
  async verify(signed, hashHex) {
    try {
      const key = await crypto.subtle.importKey('jwk', signed.public_key_jwk, RSA, false, [
        'verify',
      ]);
      const ok = await crypto.subtle.verify(
        RSA.name,
        key,
        fromBase64(String(signed.signature_value || '')),
        encoder.encode(hashHex),
      );
      return {
        ok,
        detail: ok
          ? 'Assinatura criptográfica confere com o SHA-256 do registro (certificado simulado, sem validade jurídica).'
          : 'A assinatura criptográfica não confere com o SHA-256 do registro.',
      };
    } catch {
      return { ok: false, detail: 'Assinatura ou chave pública ilegível.' };
    }
  },
};

// Real ICP-Brasil cloud provider: configured per institution (client id/secret, endpoints).
// The adapter must: run the provider's OAuth authorization for the professional, post the
// hash, receive CMS + certificate chain, and validate chain (ICP-Brasil roots), revocation
// (CRL/OCSP) and timestamp before storing. Not implemented until a provider is contracted.
const icpCloud: SignatureProvider = {
  id: 'icp_cloud',
  label: 'Certificado ICP-Brasil em nuvem',
  assurance: 'qualified',
  notice: 'Assinatura qualificada ICP-Brasil por prestador de serviço de confiança.',
  available: () => false,
  unavailableReason:
    'Nenhum prestador de assinatura ICP-Brasil em nuvem foi contratado e configurado nesta instalação.',
  async sign() {
    throw new Error('Provedor ICP-Brasil em nuvem não configurado.');
  },
  async verify() {
    return {
      ok: false,
      detail:
        'Validação de cadeia ICP-Brasil, revogação e carimbo de tempo ainda não implementada.',
    };
  },
};

export const SIGNATURE_PROVIDERS: Record<string, SignatureProvider> = {
  simulated,
  icp_cloud: icpCloud,
};

export const providerSummary = () =>
  Object.values(SIGNATURE_PROVIDERS).map((provider) => ({
    id: provider.id,
    label: provider.label,
    assurance: provider.assurance,
    notice: provider.notice,
    available: provider.available(),
    unavailable_reason: provider.available() ? '' : provider.unavailableReason,
  }));
