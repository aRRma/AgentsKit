const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', '..', '.github', 'scripts', 'release-notes.js');

const CHANGELOG = [
  '# Журнал изменений',
  '',
  '## [0.2.0] - 2026-12-20',
  '',
  '### Добавлено',
  '',
  '- Вторая версия.',
  '',
  '## [0.1.0] - 2026-12-07',
  '',
  '- Первая версия.',
  '',
].join('\n');

/**
 * Запустить скрипт во временной папке с plugin.json заданной версии и заданным CHANGELOG.md.
 * @param {import('node:test').TestContext} t контекст теста
 * @param {string} tag тег релиза
 * @param {string} [changelog] текст CHANGELOG.md
 * @param {string} [version] версия в plugin.json
 * @returns {{status: number|null, stderr: string, notes: string|null}} код выхода, stderr и текст релиза; null — файла нет
 */
function run(t, tag, changelog = CHANGELOG, version = '0.2.0') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-notes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, '.claude-plugin'));
  fs.writeFileSync(path.join(dir, '.claude-plugin', 'plugin.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(dir, 'CHANGELOG.md'), changelog);
  const out = path.join(dir, 'notes.md');
  const result = spawnSync(process.execPath, [SCRIPT, tag, out], { cwd: dir, encoding: 'utf8' });
  return {
    status: result.status,
    stderr: result.stderr,
    notes: fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : null,
  };
}

test('тег равен версии: в файле только раздел этой версии', (t) => {
  const { status, notes } = run(t, 'v0.2.0');
  assert.strictEqual(status, 0);
  assert.strictEqual(notes, '### Добавлено\n\n- Вторая версия.\n');
});

test('раздел версии последний в файле: текст до конца файла', (t) => {
  const { status, notes } = run(t, 'v0.1.0', CHANGELOG, '0.1.0');
  assert.strictEqual(status, 0);
  assert.strictEqual(notes, '- Первая версия.\n');
});

test('CHANGELOG.md с CRLF: текст тот же', (t) => {
  const { status, notes } = run(t, 'v0.2.0', CHANGELOG.replaceAll('\n', '\r\n'));
  assert.strictEqual(status, 0);
  assert.strictEqual(notes, '### Добавлено\n\n- Вторая версия.\n');
});

test('тег не равен версии из plugin.json: код 1, файла нет', (t) => {
  const { status, stderr, notes } = run(t, 'v0.1.0');
  assert.strictEqual(status, 1);
  assert.match(stderr, /Тег v0\.1\.0 не равен версии/);
  assert.strictEqual(notes, null);
});

test('в CHANGELOG.md нет раздела версии: код 1, файла нет', (t) => {
  const { status, stderr, notes } = run(t, 'v0.2.0', '# Журнал изменений\n\n## [0.1.0] - 2026-12-07\n\n- Первая версия.\n');
  assert.strictEqual(status, 1);
  assert.match(stderr, /нет раздела версии 0\.2\.0/);
  assert.strictEqual(notes, null);
});

// ловит на PR версию без раздела в журнале: иначе это покажет только release.yml, уже после пуша тега
test('у версии из plugin.json набора есть раздел в CHANGELOG.md набора', (t) => {
  const root = path.join(__dirname, '..', '..');
  const { version } = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin', 'plugin.json'), 'utf8'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-notes-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [SCRIPT, `v${version}`, path.join(dir, 'notes.md')], { cwd: root, encoding: 'utf8' });
  assert.strictEqual(result.status, 0, result.stderr);
});

test('раздел версии пуст: код 1, файла нет', (t) => {
  const { status, stderr, notes } = run(t, 'v0.2.0', '# Журнал изменений\n\n## [0.2.0] - 2026-12-20\n\n## [0.1.0] - 2026-12-07\n\n- Первая версия.\n');
  assert.strictEqual(status, 1);
  assert.match(stderr, /раздел версии 0\.2\.0 пуст/);
  assert.strictEqual(notes, null);
});
