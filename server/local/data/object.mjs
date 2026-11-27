import { fail } from '../policy.mjs';

export function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw fail(label + ' deve ser um objeto.');
  if (![Object.prototype, null].includes(Object.getPrototypeOf(value)))
    throw fail(label + ' deve conter somente dados JSON.');
  return value;
}
