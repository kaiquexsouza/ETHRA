import { ethraRuntime } from '@/platform/runtime';
export async function queryCortex(request) {
  const response = await ethraRuntime.functions.invoke('cortexGateway', request);
  const data = response?.data || response || {};
  if (data.error) throw new Error(data.error);
  return data;
}
