export const ETHRA_DATA_METHODS = Object.freeze([
  'list',
  'filter',
  'get',
  'create',
  'update',
  'bulkCreate',
  'delete',
]);

export function assertRepository(repository, entityName = 'unknown') {
  if (!repository || typeof repository !== 'object')
    throw new Error(`Repository ETHRA ausente para "${entityName}".`);

  const missing = ETHRA_DATA_METHODS.filter((method) => typeof repository[method] !== 'function');
  if (missing.length)
    throw new Error(
      `Repository ETHRA "${entityName}" sem operações obrigatórias: ${missing.join(', ')}.`,
    );
  return repository;
}

export function assertDataPort(dataPort) {
  if (!dataPort || typeof dataPort !== 'object') throw new Error('Data Port ETHRA inválido.');
  if (typeof dataPort.repository !== 'function')
    throw new Error('Data Port ETHRA precisa expor repository(entityName).');
  return dataPort;
}
