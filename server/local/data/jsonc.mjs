import { fail } from '../policy.mjs';

// No eval and no runtime dependency: comments/trailing commas are removed only outside strings.
export function parseJsonc(source) {
  const text = String(source).replace(/^\uFEFF/, '');
  let stripped = '',
    quoted = false,
    escaped = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index],
      next = text[index + 1];
    if (quoted) {
      stripped += char;
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
      stripped += char;
    } else if (char === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1;
      stripped += '\n';
    } else if (char === '/' && next === '*') {
      index += 2;
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) index += 1;
      if (index >= text.length) throw fail('Comentário JSONC não terminado.');
      index += 1;
      stripped += ' ';
    } else stripped += char;
  }
  let cleaned = '';
  quoted = false;
  escaped = false;
  for (let index = 0; index < stripped.length; index += 1) {
    const char = stripped[index];
    if (!quoted && char === ',') {
      let cursor = index + 1;
      while (/\s/.test(stripped[cursor] || '') && cursor < stripped.length) cursor += 1;
      if (stripped[cursor] === '}' || stripped[cursor] === ']') continue;
    }
    cleaned += char;
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
  }
  return JSON.parse(cleaned);
}
