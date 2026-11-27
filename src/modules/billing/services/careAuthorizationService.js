import { ethraRuntime } from '@/platform/runtime';
async function invoke(action, payload) {
  try {
    const response = await ethraRuntime.functions.invoke('billingGateway', { ...payload, action });
    const data = response?.data ?? response;
    if (data?.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.message ||
        'Não foi possível tratar o vínculo da guia.',
    );
  }
}
export const loadGuideBindingWorkspace = (payload) =>
  invoke('care_authorization_workspace', payload);
export const bindBillingCareGuide = (payload) => invoke('bind_care_authorization', payload);
