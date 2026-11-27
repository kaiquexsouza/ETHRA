import { ethraRuntime } from '@/platform/runtime';

async function request(payload) {
  try {
    const response = await ethraRuntime.functions.invoke('presentationCleanupGateway', payload);
    const data = response?.data || response;
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error || error?.message || 'Não foi possível concluir a manutenção.',
    );
  }
}
export const getPresentationCleanupStatus = () => request({ action: 'status' });
export const preparePresentationCleanup = () =>
  request({ action: 'prepare', confirmation: 'REMOVER SOMENTE DADOS DO LAB' });
export const executePresentationCleanupBatch = (jobId) =>
  request({ action: 'next', jobId, confirmation: 'REMOVER SOMENTE DADOS DO LAB' });
