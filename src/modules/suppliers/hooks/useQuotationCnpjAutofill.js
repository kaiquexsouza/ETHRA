import { useEffect, useRef, useState } from 'react';
import {
  formatCnpj,
  isValidCnpj,
  lookupOfficialCnpj,
  normalizeCnpj,
} from '@/modules/suppliers/services/supplierService';

export default function useQuotationCnpjAutofill({
  cnpj,
  suppliers = [],
  onResolved,
  enabled = true,
  debounceMs = 450,
}) {
  const [state, setState] = useState({
    status: 'idle',
    message: '',
    providerLabel: '',
    matchedSupplierId: '',
    registry: null,
  });
  const lastLookupRef = useRef('');
  const requestRef = useRef(0);
  const onResolvedRef = useRef(onResolved);

  useEffect(() => {
    onResolvedRef.current = onResolved;
  }, [onResolved]);

  useEffect(() => {
    if (!enabled) return undefined;
    const normalized = normalizeCnpj(cnpj);

    if (!normalized) {
      lastLookupRef.current = '';
      setState({
        status: 'idle',
        message: '',
        providerLabel: '',
        matchedSupplierId: '',
        registry: null,
      });
      return undefined;
    }

    if (!isValidCnpj(normalized)) {
      setState({
        status: normalized.length >= 14 ? 'invalid' : 'typing',
        message: normalized.length >= 14 ? 'CNPJ inválido.' : '',
        providerLabel: '',
        matchedSupplierId: '',
        registry: null,
      });
      return undefined;
    }

    if (lastLookupRef.current === normalized) return undefined;

    const requestId = ++requestRef.current;
    const timer = window.setTimeout(async () => {
      lastLookupRef.current = normalized;
      setState({
        status: 'loading',
        message: 'Consultando CNPJ...',
        providerLabel: '',
        matchedSupplierId: '',
        registry: null,
      });

      try {
        const data = await lookupOfficialCnpj(normalized);
        if (requestRef.current !== requestId) return;

        const matchedSupplier =
          suppliers.find((supplier) => normalizeCnpj(supplier.cnpj) === normalized) || null;

        const legalName =
          data?.legal_name || matchedSupplier?.legal_name || matchedSupplier?.trade_name || '';
        const tradeName = data?.trade_name || matchedSupplier?.trade_name || '';

        onResolvedRef.current?.({
          cnpj: normalized,
          formattedCnpj: formatCnpj(normalized),
          legalName,
          tradeName,
          registry: data,
          matchedSupplier,
        });

        setState({
          status: 'success',
          message: matchedSupplier
            ? 'CNPJ consultado e fornecedor já vinculado à Base de Fornecedores.'
            : 'CNPJ consultado. Dados cadastrais preenchidos automaticamente.',
          providerLabel: data?.provider_label || data?.provider || 'Consulta de CNPJ',
          matchedSupplierId: matchedSupplier?.id || '',
          registry: data || null,
        });
      } catch (error) {
        if (requestRef.current !== requestId) return;
        setState({
          status: 'error',
          message:
            error?.message ||
            'Não foi possível consultar o CNPJ agora. Você pode continuar o preenchimento manual.',
          providerLabel: '',
          matchedSupplierId: '',
          registry: null,
        });
      }
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [cnpj, suppliers, enabled, debounceMs]);

  const resetLookup = () => {
    lastLookupRef.current = '';
    requestRef.current += 1;
    setState({
      status: 'idle',
      message: '',
      providerLabel: '',
      matchedSupplierId: '',
      registry: null,
    });
  };

  return { ...state, resetLookup };
}
