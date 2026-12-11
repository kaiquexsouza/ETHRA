import { AsyncLocalStorage } from 'node:async_hooks';
import { localError, unavailable } from './errors.mjs';

export const gatewayContext = new AsyncLocalStorage();

export function createLocalGatewayClient() {
  const context = gatewayContext.getStore();
  if (!context?.user?.id || !context?.session)
    throw localError('Gateway sem sessão autenticada.', 401, 'ETHRA_SESSION_REQUIRED');
  const integrations = {
    Core: {
      UploadPrivateFile: ({ file }) => context.files.upload(file, context),
      CreateFileSignedUrl: (options) => context.files.sign(options, context),
      InvokeLLM: () =>
        unavailable('Integração nativa de IA Base44; selecione o provedor independente'),
      SendEmail: () => unavailable('Envio de e-mail'),
    },
  };
  const functions = {
    async invoke(name, payload) {
      if ((context.depth || 0) > 8)
        throw localError('Limite de chamadas entre gateways atingido.', 400);
      const response = await context.invoke(name, payload, {
        ...context,
        depth: (context.depth || 0) + 1,
      });
      const data = await response.json();
      if (!response.ok) {
        const error = localError(
          data.error || 'Gateway rejeitou a consulta.',
          response.status,
          data.code,
        );
        error.response = { status: response.status, data };
        throw error;
      }
      return { data };
    },
  };
  return {
    auth: { me: async () => structuredClone(context.user) },
    entities: context.store.entitiesFor(context.user),
    functions,
    integrations,
    asServiceRole: {
      entities: context.store.entitiesFor(context.user, { serviceRole: true }),
      // Só código de servidor atômico: transação reentrante e numeração sem repetição.
      transaction: (work) => context.store.transaction(work),
      nextSequence: (key, options) => context.store.nextSequence(key, options),
      functions,
      integrations,
    },
  };
}
