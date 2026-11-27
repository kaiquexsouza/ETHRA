const escape = (value: string) => value.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&');
export function literalSearch(value: string) {
  const variants: Record<string, string> = {
    a: 'aàáâãä',
    e: 'eèéêë',
    i: 'iìíîï',
    o: 'oòóôõö',
    u: 'uùúûü',
    c: 'cç',
  };
  return Array.from(value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR'))
    .map((character) => {
      const letters = variants[character];
      if (letters) return '[' + letters + letters.toUpperCase() + ']';
      if (/^[a-z]$/.test(character)) return '[' + character + character.toUpperCase() + ']';
      return escape(character);
    })
    .join('');
}
