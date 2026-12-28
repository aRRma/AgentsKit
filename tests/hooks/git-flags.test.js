const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const HOOK = path.join(__dirname, '..', '..', 'hooks', 'git-flags.js');

/**
 * Запустить хук дочерним процессом.
 * @param {string} stdin текст на stdin
 * @returns {{status: number|null, stdout: string}} код выхода и вывод
 */
function runHook(stdin) {
  const result = spawnSync(process.execPath, [HOOK], { input: stdin, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout };
}

/**
 * Запустить хук на команде оболочки.
 * @param {string} command текст команды
 * @param {string} [toolName] имя инструмента
 * @returns {{status: number|null, stdout: string}} код выхода и вывод
 */
function runCommand(command, toolName = 'Bash') {
  return runHook(JSON.stringify({ tool_name: toolName, tool_input: { command } }));
}

const DENIED = [
  'git grep -Otrue x',
  'git grep -nOtrue x',
  'git grep -n${X}Otrue x',
  'git grep --open-files=true x',
  'git grep --op=true x',
  'git grep --open-files-in-pager x',
  'git grep "-Otrue" x',
  'git -C repo grep -nOtrue x',
  'git diff --output=f',
  'git diff --output f',
  'git show --output=f',
  'git log --output=f',
  'git log --ext-diff',
  'git status && git diff --output=f',
  '(git diff --output=f)',
  'git diff --out\\put=f',
  '& "C:\\Program Files\\Git\\cmd\\git.exe" diff --output=f',
  // обратная косая перед переводом строки: Bash склеивает строки
  'git diff --ou\\\ntput=f',
  'git diff -\\\n-output=f',
  'git log --ex\\\r\nt-diff',
];

const ALLOWED = [
  'git grep --untracked x',
  'git grep -n -o x',
  'git grep --only-matching x',
  'git log --oneline',
  'git log --no-ext-diff',
  'git diff --stat',
  'git diff -Oorderfile',
  'git diff --output-indicator-new=+',
  'dotnet publish --output out',
  'ls -O',
  // заглавная O в значении параметра другой программы - не флаг -O
  'git grep -n x; dotnet build -clp:ErrorsOnly',
  'git grep -n x; dotnet build -p:OutDir=out',
  'git log --oneline \\\n--stat',
  '',
];

/**
 * Команда одной строкой для имени теста.
 * @param {string} command текст команды
 * @returns {string} команда, где перевод строки заменён на «⏎»
 */
function oneLine(command) {
  return command.replace(/\r?\n/g, '⏎');
}

for (const command of DENIED) {
  test(`запрет: ${oneLine(command)}`, () => {
    const result = runCommand(command);
    assert.strictEqual(result.status, 0);
    const output = JSON.parse(result.stdout).hookSpecificOutput;
    assert.strictEqual(output.hookEventName, 'PreToolUse');
    assert.strictEqual(output.permissionDecision, 'deny');
    assert.match(output.permissionDecisionReason, /git-flags/);
  });
}

for (const command of ALLOWED) {
  test(`пропуск: ${oneLine(command) || '(пустая команда)'}`, () => {
    const result = runCommand(command);
    assert.strictEqual(result.status, 0);
    assert.strictEqual(result.stdout, '');
  });
}

test('запрет действует и для PowerShell', () => {
  const result = runCommand('git diff --output=f', 'PowerShell');
  assert.strictEqual(result.status, 0);
  assert.strictEqual(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, 'deny');
});

test('вход не JSON: код 2, команда блокируется', () => {
  const result = runHook('not json');
  assert.strictEqual(result.status, 2);
  assert.strictEqual(result.stdout, '');
});
