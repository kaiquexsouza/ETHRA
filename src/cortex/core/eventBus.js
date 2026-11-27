export class CortexEventBus {
  constructor() {
    this.listeners = new Set();
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event) {
    const normalized = {
      id: event.id || crypto.randomUUID(),
      timestamp: event.timestamp || new Date().toISOString(),
      ...event,
    };
    this.listeners.forEach((listener) => listener(normalized));
    return normalized;
  }
}

export const cortexEventBus = new CortexEventBus();
