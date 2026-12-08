const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const HOOK = path.join(__dirname, '..', '..', 'hooks', 'prefer-lsp.js');

// Grep без glob и type: хук отвечает напоминанием про LSP
const GREP = { tool_name: 'Grep', tool_input: { pattern: 'x' } };

/**
 * Временная папка теста; удаляется после него.
 * @param {import('node:test').TestContext} t контекст теста
 * @returns {string} путь папки
 */
function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prefer-lsp-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/**
 * Запустить хук дочерним процессом. Домашняя папка подменена: хук не должен писать в настоящую.
 * @param {string} stdin текст на stdin
 * @param {string} home подменная домашняя папка
 * @param {string} [dataDir] значение CLAUDE_PLUGIN_DATA; без него переменной нет
 * @returns {{status: number|null, stdout: string}} код выхода и вывод
 */
function runHook(stdin, home, dataDir) {
  const env = { ...process.env, HOME: home, USERPROFILE: home };
  delete env.CLAUDE_PLUGIN_DATA;
  if (dataDir !== undefined) env.CLAUDE_PLUGIN_DATA = dataDir;
  const result = spawnSync(process.execPath, [HOOK], { input: stdin, env, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

/**
 * Все файлы папки рекурсивно, пути относительно неё через "/".
 * @param {string} dir папка
 * @returns {string[]} отсортированные пути файлов
 */
function listFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))
    .sort();
}

test('состояние пишется в папку из CLAUDE_PLUGIN_DATA, повторного напоминания нет', (t) => {
  const root = tempDir(t);
  const dataDir = path.join(root, 'data');
  const input = JSON.stringify({ ...GREP, session_id: 'abc-123' });

  const first = runHook(input, root, dataDir);
  assert.strictEqual(first.status, 0);
  assert.match(JSON.parse(first.stdout).hookSpecificOutput.additionalContext, /LSP/);
  assert.deepStrictEqual(listFiles(root), ['data/prefer-lsp/abc-123.reminded.json']);

  const second = runHook(input, root, dataDir);
  assert.strictEqual(second.status, 0);
  assert.strictEqual(second.stdout, '');
});

test('без CLAUDE_PLUGIN_DATA хук завершается с кодом 0 и файлов не создаёт', (t) => {
  const root = tempDir(t);
  const input = JSON.stringify({ ...GREP, session_id: 'abc-123' });

  for (const dataDir of [undefined, '']) {
    const result = runHook(input, root, dataDir);
    assert.strictEqual(result.status, 0);
    assert.match(JSON.parse(result.stdout).hookSpecificOutput.additionalContext, /LSP/);
  }
  assert.deepStrictEqual(listFiles(root), []);
});

test('session_id вида ../../x не создаёт файл вне папки состояния', (t) => {
  const root = tempDir(t);
  const dataDir = path.join(root, 'data');

  const result = runHook(JSON.stringify({ ...GREP, session_id: '../../x' }), root, dataDir);
  assert.strictEqual(result.status, 0);
  assert.deepStrictEqual(listFiles(root), ['data/prefer-lsp/x.reminded.json']);
});

test('heredoc с записью в файл в Bash запрещён', (t) => {
  const root = tempDir(t);
  const input = JSON.stringify({
    tool_name: 'Bash',
    tool_input: { command: "cat > notes.txt <<'EOF'\ntext\nEOF" },
    session_id: 'abc-123',
  });

  const result = runHook(input, root, path.join(root, 'data'));
  assert.strictEqual(result.status, 0);
  assert.strictEqual(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('вход не JSON: код 0 и пустой вывод', (t) => {
  const root = tempDir(t);

  const result = runHook('not json', root, path.join(root, 'data'));
  assert.strictEqual(result.status, 0);
  assert.strictEqual(result.stdout, '');
});
