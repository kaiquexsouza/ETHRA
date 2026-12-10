// Motor da caracterização: fixa relógio, bloqueia rede, roda casos.mjs e imprime uma linha por caso.
// Não editar para acrescentar caso (use casos.mjs) nem regra (use alvos.mjs).

const AGORA = Date.parse('2026-12-10T12:00:00-03:00');
const DataReal = Date;
class DataFixa extends DataReal {
  constructor(...args) {
    super(...(args.length ? args : [AGORA]));
  }
  static now() {
    return AGORA;
  }
}
globalThis.Date = DataFixa;
globalThis.fetch = () => {
  throw new Error('rede bloqueada na caracterização');
};

const texto = (valor) =>
  JSON.stringify(valor, (_chave, v) => (v === undefined ? '<undefined>' : Number.isNaN(v) ? '<NaN>' : v));

const { default: alvos } = await import('./alvos.mjs');
const { default: casos } = await import('./casos.mjs');

const nomes = new Set();
for (const { nome, alvo, entradas } of casos) {
  if (nomes.has(nome)) throw new Error(`caso repetido: ${nome}`);
  nomes.add(nome);
  const funcao = alvos[alvo];
  if (typeof funcao !== 'function') throw new Error(`alvo desconhecido em ${nome}: ${alvo}`);
  let saida;
  try {
    saida = texto(await funcao(...entradas));
  } catch (erro) {
    saida = `ERRO ${erro?.message ?? erro}`;
  }
  console.log(`${nome} | ${alvo}${texto(entradas)} => ${saida}`);
}
