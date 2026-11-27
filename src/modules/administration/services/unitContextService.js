import { ethraRuntime } from '@/platform/runtime';
import {
  loadCompatibleUnitDirectory,
  unsupportedUnitDirectoryAction,
} from './unitDirectoryCompatibility';

export async function loadAuthorizedUnits({ expectedUserId = '' } = {}) {
  try {
    const response = await ethraRuntime.functions.invoke('processInboxGateway', {
      action: 'list_units',
    });
    const data = response?.data ?? response;
    if (data?.error) throw Object.assign(new Error(data.error), { status: response?.status || 0 });
    if (!data?.complete || !Array.isArray(data.units))
      throw new Error('Resposta incompleta ao carregar unidades autorizadas.');
    return data.units;
  } catch (error) {
    if (unsupportedUnitDirectoryAction(error)) {
      return loadCompatibleUnitDirectory({ expectedUserId });
    }
    throw new Error(
      error?.response?.data?.error ||
        error?.message ||
        'Não foi possível verificar as unidades autorizadas.',
    );
  }
}
