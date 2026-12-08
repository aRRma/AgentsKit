// PreToolUse-хук: две подсказки, которые НЕ блокируют вызов, и один запрет (heredoc в файл, см. ниже).
// 1) LSP: для C#-кода первым выбором остается csharp-lsp. Раньше хук отклонял вызов (exit 2);
//    от запрета отказались - LSP на методах дает ложные "нет ссылок" (findReferences молчал о
//    методе, у которого есть вызовы), без текстового поиска как перекрестной проверки остается
//    слепая зона.
// 2) Выделенные тулы: по логам сессий (03.09.2026) cat/grep/sed/find через Bash/PowerShell
//    обходятся в разы дороже по токенам, чем Read/Grep/Edit/Glob для той же задачи - например,
//    sed в среднем 2733 симв/вызов против 222 у Edit за ту же правку.
//    В режиме permission_mode = "auto" harness сам предписывает работать через Bash (cat, grep,
//    sed, heredoc) и брать Read/Edit/Write только когда Bash не справляется, - подсказки про
//    выделенные тулы там спорят с режимом, поэтому в auto они отключены (03.09.2026).
//    LSP-подсказка для C# от режима не зависит.

const LSP_HINT =
  'Для навигации по C# первым выбором остается LSP (csharp-lsp): workspaceSymbol, ' +
  'findReferences, goToDefinition/goToImplementation, incomingCalls/outgoingCalls. ' +
  'Текстовый поиск допустим как перекрестная проверка - особенно когда LSP вернул ' +
  '"нет ссылок" на метод, у которого вызовы точно есть. Если LSP еще не загружен - ' +
  'ToolSearch "select:LSP".';

// ".cs" как самостоятельное расширение: .csproj, .cshtml, .csv под напоминание не попадают
const CS_EXTENSION = /\.cs(?![a-z0-9])/i;

// "cs" внутри раскрытия скобок: **/*.{cs,cshtml}, --include=*.{json,cs}
const CS_IN_BRACES = /[{,]\s*cs\s*[,}]/i;

/**
 * Указывает ли текст на C#-файлы.
 * @param {string} text глоб, путь или команда оболочки
 * @returns {boolean} true, если текст адресует .cs
 */
function targetsCs(text) {
  return CS_EXTENSION.test(text) || CS_IN_BRACES.test(text);
}

/**
 * Проверить вызов инструмента Grep.
 * @param {object} toolInput вход инструмента
 * @returns {string|null} напоминание или null, если оно не нужно
 */
function checkGrep(toolInput) {
  const glob = String(toolInput.glob || '');
  const type = String(toolInput.type || '');
  const path = String(toolInput.path || '');

  if (type === 'cs' || type === 'csharp' || targetsCs(glob) || targetsCs(path)) {
    return 'Grep по C#-файлам. ' + LSP_HINT;
  }

  // без glob и type поиск идет по всему репозиторию, включая .cs
  if (!glob && !type) {
    return 'Grep без glob и type пойдет и по C#-коду. ' + LSP_HINT;
  }

  return null;
}

// vs выделенный тул: cat/find/awk маппятся 1:1, grep-семейство - отдельный случай (см. ниже),
// echo сюда намеренно не включен - слишком много легитимных применений (heredoc, git-сообщения)
const VERB_TOOL_HINT = {
  cat: 'вместо cat используйте Read - тогда harness отслеживает состояние файла и напомнит не перечитывать его зря после Edit',
  find: 'вместо find используйте Glob',
  awk: 'если это просто фильтрация/вывод, вместо awk обычно хватает Grep (-o или context-режим) или Read; используйте awk, только если нужна настоящая построчная обработка',
};

/**
 * Первая команда в цепочке после отбрасывания ведущих "cd <dir> && " / "cd <dir> ; ".
 * @param {string} command текст команды
 * @returns {string} имя команды в нижнем регистре
 */
function coreVerb(command) {
  let cmd = command.trim();
  for (let i = 0; i < 5; i++) {
    const m = cmd.match(/^cd\s+("[^"]+"|'[^']+'|\S+)\s*(&&|;)\s*/);
    if (!m) break;
    cmd = cmd.slice(m[0].length);
  }
  const first = (cmd.trim().split(/\s+/)[0] || '').replace(/^["']|["']$/g, '');
  return first.toLowerCase();
}

/**
 * Проверить вызов оболочки: текстовый поиск по C#-коду и обход выделенных тулов.
 * @param {object} toolInput вход инструмента
 * @param {boolean} autoMode режим разрешений "auto": подсказки про выделенные тулы не выдаются
 * @returns {string|null} напоминание или null, если оно не нужно
 */
function checkShell(toolInput, autoMode) {
  const command = String(toolInput.command || '');

  const usesSearchTool = /(^|[|;&(\s])(grep|egrep|fgrep|rg|ag|ack|Select-String|sls)\b/i.test(command);
  if (usesSearchTool && targetsCs(command)) {
    return 'Текстовый поиск по C#-файлам через оболочку. ' + LSP_HINT;
  }

  // в auto-режиме cat/grep/sed через Bash - ожидаемое поведение, а не обход тулов
  if (autoMode) return null;

  const verb = coreVerb(command);
  if (VERB_TOOL_HINT[verb]) {
    return `Команда начинается с "${verb}" вместо выделенного тула: ${VERB_TOOL_HINT[verb]}.`;
  }
  if (verb === 'grep' || verb === 'egrep' || verb === 'fgrep') {
    return 'Команда начинается с "' + verb + '" вместо тула Grep: используйте Grep (files_with_matches, если нужен только список файлов, - в разы дешевле content-режима).';
  }
  if (verb === 'sed') {
    return 'Команда начинается с "sed": для правки файла используйте Edit - по логам сессий он в среднем на порядок дешевле по токенам за ту же правку.';
  }

  return null;
}

// Единственный запрет. По логам сессий (07.09.2026) все 16 сбоев Bash с "unexpected EOF while
// looking for matching quote" - это `cat > File.cs <<'EOF' ... EOF` с кириллицей, кавычками и
// бэктиками в тексте: Git Bash на Windows разбирает тело как часть команды. Даже когда запись
// удается, harness не видит ее - следующий Edit падает с "File has not been read yet", а
// кодировка зависит от кодовой страницы оболочки. Write/Edit делают то же надежно, поэтому
// здесь блокировка оправдана: сбой не вероятен, а гарантирован.
const HEREDOC = /<<-?\s*['"]?[A-Za-z_][A-Za-z0-9_]*['"]?/;
// перенаправление в путь: не `2>&1`, не `>&2`, не `&>`; `>>` (дозапись) - тоже запись в файл
const REDIRECT_TO_PATH = /(?:^|[^&\d>])>{1,2}\s*["']?([^\s"'&|;<>]+)/g;

/**
 * Пишет ли команда heredoc в файл.
 * @param {string} command текст команды Bash
 * @returns {string|null} путь файла-приемника или null, если это не heredoc в файл
 */
function heredocToFile(command) {
  const marker = command.match(HEREDOC);
  if (!marker) return null;
  // перенаправления команды стоят на ее строке; тело heredoc ниже - там ">" это просто текст
  const lineEnd = command.indexOf('\n', marker.index);
  const head = lineEnd < 0 ? command : command.slice(0, lineEnd);
  for (const match of head.matchAll(REDIRECT_TO_PATH)) {
    const target = match[1];
    if (/^\/dev\/null$/i.test(target) || /^nul$/i.test(target)) continue;
    return target;
  }
  return null;
}

const fs = require('fs');
const path = require('path');

// Одно и то же напоминание в сессии показываем один раз: по логам (03.09.2026) LSP-подсказка
// срабатывала на 90% вызовов Grep, а подсказки по cat/grep/sed/find - на 28% вызовов оболочки,
// каждый раз тем же текстом. Ключ дедупликации - тип подсказки, файл состояния - на сессию.
// Папка состояния - своя подпапка в папке данных плагина (CLAUDE_PLUGIN_DATA): чистка ниже
// удаляет в ней все старые файлы. Без переменной состояния нет, напоминание повторяется.
const STATE_DIR = process.env.CLAUDE_PLUGIN_DATA ? path.join(process.env.CLAUDE_PLUGIN_DATA, 'prefer-lsp') : '';

/**
 * Показывалось ли уже напоминание этого типа в сессии; если нет - отметить как показанное
 * и мимоходом подчистить файлы состояния старше 3 дней.
 * @param {string} sessionId идентификатор сессии: только символы, безопасные для имени файла
 * @param {string} kind тип напоминания (например "grep-cs", "shell-cat")
 * @returns {boolean} true, если напоминание уже показывалось
 */
function alreadyReminded(sessionId, kind) {
  if (!STATE_DIR) return false;
  const file = path.join(STATE_DIR, sessionId + '.reminded.json');
  let shown = {};
  try {
    shown = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    // файла еще нет
  }
  if (shown[kind]) return true;
  shown[kind] = true;
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(file, JSON.stringify(shown));

    // мимоходом подчищаем файлы состояния старше 3 дней
    if (Math.random() < 0.02) {
      const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
      for (const f of fs.readdirSync(STATE_DIR)) {
        const fp = path.join(STATE_DIR, f);
        try {
          if (fs.statSync(fp).mtimeMs < cutoff) fs.unlinkSync(fp);
        } catch (e) {
          // файл могли удалить параллельно - не мешаем работе
        }
      }
    }
  } catch (e) {
    // не смогли записать - лучше напомнить лишний раз, чем упасть
  }
  return false;
}

/**
 * JSON только из ASCII: не-ASCII символы (кириллица подсказок, русские пути) уходят как \uXXXX,
 * поэтому результат не зависит от кодовой страницы оболочки (cp866/cp1251 на русской Windows).
 * @param {object} obj объект для вывода
 * @returns {string} JSON-строка без символов выше U+007F
 */
function asciiJson(obj) {
  return JSON.stringify(obj).replace(/[^ -~]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

let raw = '';
// без setEncoding многобайтовый символ, разрезанный границей 64К-чанка, превращается в мусор
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => (raw += chunk));
process.stdin.on('end', () => {
  try {
    const input = JSON.parse(raw);
    const sessionId = String(input.session_id || '').replace(/[^A-Za-z0-9-]/g, '') || 'unknown';
    const toolName = String(input.tool_name || '');
    const toolInput = input.tool_input || {};
    const autoMode = String(input.permission_mode || '') === 'auto';

    // запрет - до подсказок и без дедупликации: он должен срабатывать каждый раз
    const heredocTarget = toolName === 'Bash' ? heredocToFile(String(toolInput.command || '')) : null;
    if (heredocTarget) {
      console.log(
        asciiJson({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            permissionDecision: 'deny',
            permissionDecisionReason:
              `Heredoc с записью в файл "${heredocTarget}" запрещен: в Git Bash на Windows кавычки, ` +
              'бэктики и кириллица в тексте ломают разбор команды (unexpected EOF), кодировка файла ' +
              'зависит от кодовой страницы, а harness не видит запись и следующий Edit упадет. ' +
              'Новый файл - Write, правка - Edit; скрипт для запуска - тоже Write в scratchpad.',
          },
        })
      );
      process.exit(0);
    }

    let reminder =
      toolName === 'Grep'
        ? checkGrep(toolInput)
        : toolName === 'Bash' || toolName === 'PowerShell'
          ? checkShell(toolInput, autoMode)
          : null;

    // тип подсказки: для оболочки - ведущая команда, для Grep - сам факт поиска по C#
    const kind = toolName === 'Grep' ? 'grep-cs' : 'shell-' + coreVerb(String(toolInput.command || ''));
    if (reminder && alreadyReminded(sessionId, kind)) {
      reminder = null;
    }

    if (reminder) {
      // решение о разрешении хук не выносит; напоминание попадает Claude как дополнительный контекст
      console.log(
        asciiJson({
          hookSpecificOutput: {
            hookEventName: 'PreToolUse',
            additionalContext: reminder,
          },
        })
      );
    }
  } catch (e) {
    // ошибка разбора входа - не мешаем работе
  }

  process.exit(0);
});
