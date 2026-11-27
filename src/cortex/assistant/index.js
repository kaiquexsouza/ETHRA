// Public package surface. Consumer supplies an authorized transport; no Base44 client is imported here.
export {
  CortexAssistantProvider,
  CortexContextBridge,
  useCortexAssistant,
} from './CortexAssistantProvider';
export { default as CortexAssistantDock } from './CortexAssistantDock';
export { default as CortexAnswer } from './CortexAnswer';
export { createHostCortexTransport } from './hostTransport';
// Import assistant.css in the host shell. The large 3D brain is optional and is not imported by this entry.
