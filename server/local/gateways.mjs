import { registerHooks, stripTypeScriptTypes, createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gatewayContext } from './gateway-context.mjs';
import { localError } from './errors.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const bridge = new URL('./gateway-sdk.mjs', import.meta.url).href;
const require = createRequire(import.meta.url);

export async function loadGateways({ env = process.env } = {}) {
  const entries = (await readdir(resolve(root, 'base44/functions'), { withFileTypes: true }))
    .filter((item) => item.isDirectory() && item.name !== '_shared')
    .map((item) => item.name)
    .sort();
  const handlers = new Map();
  const previousDeno = globalThis.Deno;
  const functionRoot = pathToFileURL(resolve(root, 'base44/functions')).href + '/';
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.startsWith(functionRoot)) {
        if (specifier === 'npm:@base44/sdk') return { url: bridge, shortCircuit: true };
        if (specifier === 'npm:jszip')
          return { url: pathToFileURL(require.resolve('jszip')).href, shortCircuit: true };
        if (/^(npm:|https?:)/.test(specifier))
          throw new Error(`Dependência não portada: ${specifier}`);
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (url.startsWith(functionRoot) && new URL(url).pathname.endsWith('.ts')) {
        return {
          format: 'module',
          shortCircuit: true,
          source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), {
            mode: 'transform',
            sourceUrl: url,
          }),
        };
      }
      return next(url, context);
    },
  });
  let pending;
  globalThis.Deno = {
    env: { get: (key) => (key === 'CORTEX_AI_PROVIDER' ? env[key] || 'deterministic' : env[key]) },
    serve: (handler) => {
      pending = handler;
    },
  };
  try {
    for (const name of entries) {
      pending = undefined;
      await import(
        `${pathToFileURL(resolve(root, 'base44/functions', name, 'entry.ts')).href}?local=${randomUUID()}`
      );
      if (typeof pending !== 'function') throw new Error(`Gateway ${name} sem handler.`);
      handlers.set(name, pending);
    }
  } catch (error) {
    hooks.deregister();
    globalThis.Deno = previousDeno;
    throw error;
  }
  async function invoke(name, payload, context) {
    const handler = handlers.get(name);
    if (!handler)
      throw localError(`Gateway local indisponível: ${name}`, 404, 'LOCAL_GATEWAY_UNKNOWN');
    const request = new Request(`${context.origin}/api/local/functions/${name}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${context.session.bearer}`,
      },
      body: JSON.stringify(payload ?? {}),
    });
    return gatewayContext.run({ ...context, invoke }, () => handler(request));
  }
  return {
    invoke,
    names: [...handlers.keys()],
    close: () => {
      hooks.deregister();
      globalThis.Deno = previousDeno;
    },
  };
}
