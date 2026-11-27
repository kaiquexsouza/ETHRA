// Operators exercised by gateway integration tests; unknown operators fail explicitly.
export function matchesEntityFilter(row, query = {}) {
  return Object.entries(query).every(([key, value]) => {
    if (key === '$or') return value.some((part) => matchesEntityFilter(row, part));
    if (key === '$and') return value.every((part) => matchesEntityFilter(row, part));
    if (value && typeof value === 'object' && !Array.isArray(value))
      return Object.entries(value).every(([operator, operand]) => {
        // As in the stores: null in $in also matches an absent field.
        if (operator === '$in')
          return operand.includes(row[key]) || (operand.includes(null) && row[key] === undefined);
        if (operator === '$all')
          return Array.isArray(row[key]) && operand.every((item) => row[key].includes(item));
        if (operator === '$regex') return new RegExp(operand, 'u').test(String(row[key] || ''));
        throw new Error('Unsupported TEST filter operator: ' + operator);
      });
    return row[key] === value;
  });
}
