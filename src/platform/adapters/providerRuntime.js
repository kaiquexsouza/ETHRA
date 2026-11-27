// Vite replaces this module at build time for an independent local installation.
// Keeping selection static prevents the inactive provider from initializing its SDK.
export {
  base44Runtime as providerRuntime,
  base44RuntimeMeta as providerRuntimeMeta,
} from './base44/runtime';
