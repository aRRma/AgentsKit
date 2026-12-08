const { test } = require('node:test');
const assert = require('node:assert');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const HOOK = path.join(ROOT, 'hooks', 'subagent-rules.js');
const MARKER = '<!-- main-only';

test('subagent-rules.js отдаёт правила без раздела после main-only', () => {
  const all = fs.readFileSync(path.join(ROOT, 'rules', 'arrma.md'), 'utf8');
  const cut = all.indexOf(MARKER);
  assert.ok(cut > 0, 'в rules/arrma.md есть метка main-only');
  const firstLine = all.split(/\r?\n/)[0];
  // первая непустая строка после строки с меткой: субагент её получить не должен
  const mainOnlyLine = all
    .slice(cut)
    .split(/\r?\n/)
    .slice(1)
    .find((line) => line.trim() !== '');
  assert.ok(mainOnlyLine, 'после метки main-only есть текст');

  const result = spawnSync(process.execPath, [HOOK], { encoding: 'utf8' });
  assert.strictEqual(result.status, 0);
  const output = JSON.parse(result.stdout).hookSpecificOutput;
  assert.strictEqual(output.hookEventName, 'SubagentStart');
  assert.ok(output.additionalContext.startsWith(firstLine));
  assert.ok(!output.additionalContext.includes(MARKER));
  assert.ok(!output.additionalContext.includes(mainOnlyLine));
});
