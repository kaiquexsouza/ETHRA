import { ethraRuntime } from '@/platform/runtime';
import { ethraData } from '@/platform/data';

async function call(payload) {
  try {
    const result = await ethraRuntime.functions.invoke('billingGateway', payload);
    const data = result?.data || result || {};
    if (data.error) throw new Error(data.error);
    return data;
  } catch (error) {
    throw new Error(
      error?.response?.data?.error ||
        error?.data?.error ||
        error.message ||
        'Não foi possível carregar os vínculos profissionais.',
    );
  }
}
export const professionalWorkspace = (organizationId) =>
  call({ action: 'professional_workspace', organizationId });
export const listProfessionalChoices = ({ organizationId, unitId, performedAt }) =>
  call({ action: 'professional_choices', organizationId, unitId, performedAt });
export const saveHealthProfessional = ({ organizationId, id = '', record }) =>
  call({ action: 'save_professional', organizationId, id, record });
export const saveProfessionalDocument = ({ organizationId, record }) =>
  call({ action: 'save_professional_document', organizationId, record });
export const saveProfessionalEngagement = ({ organizationId, id = '', record }) =>
  call({ action: 'save_engagement', organizationId, id, record });
export const saveBillingSpecialty = ({ organizationId, id = '', record }) =>
  call({ action: 'save_specialty', organizationId, id, record });
export const loadProfessionalOrganizations = () =>
  ethraData.Organization.filter({ status: 'active' });
