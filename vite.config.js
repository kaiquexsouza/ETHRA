import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig(async ({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const runtime = String(process.env.VITE_ETHRA_RUNTIME || env.VITE_ETHRA_RUNTIME || 'base44')
    .trim()
    .toLowerCase();
  if (!['base44', 'local'].includes(runtime))
    throw new Error(`Runtime ETHRA desconhecido: ${runtime}.`);

  const plugins = [react()];

  // Vercel serves the static app, so omit Builder-only editor and preview tooling.
  if (runtime === 'base44' && !process.env.VERCEL) {
    const { default: base44 } = await import('@base44/vite-plugin');
    plugins.unshift(
      base44({
        legacySDKImports: process.env.BASE44_LEGACY_SDK_IMPORTS === 'true',
        hmrNotifier: true,
        navigationNotifier: true,
        analyticsTracker: true,
        visualEditAgent: true,
      }),
    );
  }

  return {
    plugins,
    resolve: {
      alias: [
        ...(runtime === 'local'
          ? [
              {
                find: '@/platform/adapters/providerRuntime',
                replacement: fileURLToPath(
                  new URL('./src/platform/adapters/local/runtime.js', import.meta.url),
                ),
              },
            ]
          : []),
        { find: '@', replacement: fileURLToPath(new URL('./src', import.meta.url)) },
      ],
    },
    server: runtime === 'local' ? { host: '127.0.0.1' } : undefined,
    define: {
      __ETHRA_RUNTIME__: JSON.stringify(runtime),
      'import.meta.env.VITE_ETHRA_RUNTIME': JSON.stringify(runtime),
    },
  };
});
