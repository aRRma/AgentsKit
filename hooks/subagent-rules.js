#!/usr/bin/env node
// SubagentStart: отдаёт субагенту общую часть rules/arrma.md — до метки main-only. Вывод SessionStart до субагентов не доходит.
const fs = require('fs');
const path = require('path');

const all = fs.readFileSync(path.join(__dirname, '..', 'rules', 'arrma.md'), 'utf8');
const cut = all.indexOf('<!-- main-only');
const rules = cut < 0 ? all : all.slice(0, cut).trimEnd() + '\n';
process.stdout.write(JSON.stringify({
  hookSpecificOutput: { hookEventName: 'SubagentStart', additionalContext: rules },
}));
