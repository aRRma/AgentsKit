// Проверяет, что тег равен версии из plugin.json, и пишет в файл раздел этой версии из CHANGELOG.md.
// Запуск из корня репозитория: node .github/scripts/release-notes.js <тег> <файл для текста>
'use strict';

const fs = require('node:fs');

/**
 * Напечатать ошибку и выйти с кодом 1.
 * @param {string} message текст ошибки
 * @returns {never}
 */
function fail(message) {
  console.error(message);
  process.exit(1);
}

const [tag, outFile] = process.argv.slice(2);
if (!tag || !outFile) fail('Запуск: node .github/scripts/release-notes.js <тег> <файл для текста>');

const { version } = JSON.parse(fs.readFileSync('.claude-plugin/plugin.json', 'utf8'));
if (tag !== `v${version}`) fail(`Тег ${tag} не равен версии из plugin.json: нужен v${version}`);

const lines = fs.readFileSync('CHANGELOG.md', 'utf8').split(/\r?\n/);
const start = lines.findIndex((line) => line.startsWith(`## [${version}]`));
if (start < 0) fail(`В CHANGELOG.md нет раздела версии ${version}`);
const next = lines.findIndex((line, i) => i > start && line.startsWith('## '));
const notes = lines
  .slice(start + 1, next < 0 ? lines.length : next)
  .join('\n')
  .trim();
if (!notes) fail(`В CHANGELOG.md раздел версии ${version} пуст`);

fs.writeFileSync(outFile, `${notes}\n`);
