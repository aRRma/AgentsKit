// PreToolUse-хук: запрещает команду git с флагом, который пишет файл или запускает программу.
// Разрешения вида Bash(git diff *) такие флаги пропускают: "*" подходит под любой текст.
// Разбор грубый, по словам всей команды: запрет сработает и на такой же флаг другой программы
// в составной команде, и на такое же слово в тексте сообщения коммита. Ложный запрет безвреден:
// команды можно запустить по отдельности, сообщение - передать файлом (git commit -F).

// [флаг, наименьшая длина сокращения]. git grep принимает сокращение длинного флага
// (--op=true); diff, log и show в git 2.53 сокращения отвергают - запрет на них с запасом.
const LONG_FLAGS = [
  ['--output', 5],
  ['--ext-diff', 5],
  ['--open-files-in-pager', 4],
];

/**
 * Найти в команде git запрещенный флаг.
 * @param {string} command текст команды оболочки
 * @returns {string|null} полное имя флага или null, если команда без git или без таких флагов
 */
function forbiddenFlag(command) {
  // обратную косую с переводом строки Bash убирает, склеивая строки: --ou\<перевод>tput доходит до git как --output;
  // кавычки оболочка снимает сама: "-Otrue" доходит до git как -Otrue; бэктик в PowerShell - знак экранирования
  const words = command
    .replace(/\\\r?\n/g, '')
    .replace(/['"`]/g, '')
    .split(/[\s;&|()<>]+/)
    .filter(Boolean);

  const isGit = (word) => /^git(\.exe)?$/i.test(word.split(/[\\/]/).pop());
  if (!words.some(isGit)) return null;

  // обратную косую оболочка тоже снимает: --out\put доходит до git как --output
  const args = words.map((word) => word.replace(/\\/g, ''));
  const grep = args.includes('grep');

  for (const arg of args) {
    const name = arg.split('=')[0];
    for (const [flag, minLength] of LONG_FLAGS) {
      if (name.length >= minLength && flag.startsWith(name)) return flag;
    }
    // -O у git grep запускает программу, в связке коротких флагов тоже: -nOtrue;
    // у git diff -O<файл> задает порядок файлов и безвреден
    if (grep && /^-[^-:=]*O/.test(arg)) return '-O';
  }
  return null;
}

/**
 * JSON только из ASCII: кириллица уходит как \uXXXX, результат не зависит от кодовой страницы оболочки.
 * @param {object} obj объект для вывода
 * @returns {string} JSON-строка без символов выше U+007F
 */
function asciiJson(obj) {
  return JSON.stringify(obj).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

let raw = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (raw += chunk));
process.stdin.on('end', () => {
  let flag;
  try {
    flag = forbiddenFlag(String((JSON.parse(raw).tool_input || {}).command || ''));
  } catch (e) {
    // вход не разобран - команду не пропускаем: код 2 блокирует вызов
    console.error('git-flags: hook input is not valid JSON, command blocked: ' + e.message);
    process.exit(2);
  }

  if (flag) {
    console.log(
      asciiJson({
        hookSpecificOutput: {
          hookEventName: 'PreToolUse',
          permissionDecision: 'deny',
          permissionDecisionReason:
            `Хук git-flags плагина arrma: команда git с флагом ${flag} запрещена - флаг пишет файл ` +
            'или запускает программу. Вывод git читай из stdout. Флаг относится к другой программе ' +
            'в составной команде - запусти команды по отдельности. Слово стоит в тексте сообщения ' +
            'коммита - передай сообщение файлом: git commit -F <файл>.',
        },
      })
    );
  }
  process.exit(0);
});
