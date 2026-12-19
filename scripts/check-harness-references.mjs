// Confere se cada `arquivo:linha` citado nas regras do harness ainda existe (linha presente e não vazia).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const REFERENCE =
  /(?<file>[\w./@-]*\w\.(?:jsonc?|jsx?|tsx?|mjs|md|py|css|html|sql|cmd)|\.gitignore|\.gitattributes):(?<first>\d+)(?:-(?<last>\d+))?/g;
// `:206` sozinho vale para o último arquivo citado na mesma linha.
const BARE = /(?<![\w./]):(?<first>\d+)(?:-(?<last>\d+))?/g;

export function referenceIssues(text, files, readLines) {
  const issues = [];
  let total = 0;
  text.split('\n').forEach((line, index) => {
    const matches = [...line.matchAll(REFERENCE), ...line.matchAll(BARE)].sort(
      (a, b) => a.index - b.index,
    );
    let cited = null;
    for (const { groups } of matches) {
      cited = groups.file ?? cited;
      if (!cited) continue;
      total += 1;
      const first = Number(groups.first);
      const last = Number(groups.last ?? groups.first);
      const candidates = files.filter((name) => name === cited || name.endsWith(`/${cited}`));
      // Nome curto pode casar com vários arquivos: basta um ter a linha.
      const found = candidates.some((name) => {
        const content = readLines(name);
        return content[first - 1]?.trim() && content.length >= last;
      });
      if (!candidates.length) issues.push(`${index + 1}: ${cited} não existe`);
      else if (!found) issues.push(`${index + 1}: ${cited}:${first} não existe ou está vazia`);
    }
  });
  return { issues, total };
}

function main() {
  const files = execFileSync('git', ['-C', root, 'ls-files', '-co', '--exclude-standard', '-z'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
    .split('\0')
    .filter((file) => file && fs.existsSync(path.join(root, file)));
  const cache = new Map();
  const readLines = (file) => {
    if (!cache.has(file))
      cache.set(file, fs.readFileSync(path.join(root, file), 'utf8').split('\n'));
    return cache.get(file);
  };
  const sources = files.filter(
    (file) => file === 'AGENTS.md' || /^harness\/(regras|papeis|fluxos)\/.+\.md$/.test(file),
  );
  let total = 0;
  const failures = [];
  for (const source of sources) {
    const result = referenceIssues(readLines(source).join('\n'), files, readLines);
    total += result.total;
    failures.push(...result.issues.map((issue) => `- ${source}:${issue}`));
  }
  if (failures.length) {
    console.error(`FAIL referências do harness:\n${failures.join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log(`PASS referências do harness: ${total} citações em ${sources.length} arquivos.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
