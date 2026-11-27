export const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
export const METADATA = {
  id: { type: 'string' },
  created_date: { type: 'string' },
  updated_date: { type: 'string' },
  created_by: { type: 'string' },
};
const USER_FIELDS = {
  email: { type: 'string' },
  full_name: { type: 'string' },
  role: { type: 'string', enum: ['admin', 'user'] },
  is_verified: { type: 'boolean' },
};
export const LOCAL_DATA_LIMITS = Object.freeze({
  pageSize: 5000,
  defaultPageSize: 100,
  maxOffset: 1000000,
  bulkSize: 1000,
  queryDepth: 12,
  queryTerms: 512,
  inValues: 10000,
  documentBytes: 2 * 1024 * 1024,
});

export function propertiesFor(schema) {
  return { ...schema.properties, ...(schema.name === 'User' ? USER_FIELDS : {}), ...METADATA };
}
