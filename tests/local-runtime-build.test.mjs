import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import configureVite from '../vite.config.js';

test('local Vite build excludes the inactive provider SDK and bootstrap parameters', async () => {
  const previous = process.env.VITE_ETHRA_RUNTIME;
  try {
    process.env.VITE_ETHRA_RUNTIME = 'local';
    const config = await configureVite({ mode: 'selfhost' });
    const result = await build({
      ...config,
      configFile: false,
      mode: 'selfhost',
      logLevel: 'silent',
      build: {
        write: false,
        minify: false,
        lib: {
          entry: fileURLToPath(new URL('../src/platform/runtime.js', import.meta.url)),
          formats: ['es'],
        },
      },
    });
    const outputs = (Array.isArray(result) ? result : [result]).flatMap((item) => item.output);
    const modules = outputs
      .filter((item) => item.type === 'chunk')
      .flatMap((chunk) => Object.keys(chunk.modules));
    assert.ok(modules.some((id) => /adapters[/\\]local[/\\]runtime\.js/.test(id)));
    assert.equal(
      modules.some((id) => /@base44|adapters[/\\]base44/.test(id)),
      false,
    );
    const code = outputs
      .filter((item) => item.type === 'chunk')
      .map((chunk) => chunk.code)
      .join('\n');
    assert.match(code, /\/api\/local\//);
    assert.doesNotMatch(code, /base44_access_token|base44Params|app\.base44\.com/);
  } finally {
    if (previous === undefined) delete process.env.VITE_ETHRA_RUNTIME;
    else process.env.VITE_ETHRA_RUNTIME = previous;
  }
});

test('unknown runtime configuration fails closed before building any provider', async () => {
  const previous = process.env.VITE_ETHRA_RUNTIME;
  try {
    process.env.VITE_ETHRA_RUNTIME = 'invalid-provider';
    await assert.rejects(configureVite({ mode: 'selfhost' }), /Runtime ETHRA desconhecido/);
  } finally {
    if (previous === undefined) delete process.env.VITE_ETHRA_RUNTIME;
    else process.env.VITE_ETHRA_RUNTIME = previous;
  }
});
