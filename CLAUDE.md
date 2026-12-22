Установка — плагином (`README.md`, раздел «Установка»): пользователи ставят набор с GitHub, `claude plugin install arrma --marketplace aRRma/AgentsKit`; для разработки — из клона, `claude plugin install arrma --marketplace ./` из папки набора. Обе команды пишут в `~/.claude`: сначала согласие пользователя. Из клона плагин читается из этой папки: правка в ней действует с новой сессии или после `/reload-plugins`. Команды `claude` нет в PATH (стоит только расширение VS Code) — запускай `claude.exe` последней версии из `~/.vscode/extensions/anthropic.claude-code-<версия>-win32-x64/resources/native-binary/`. `CLAUDE_CONFIG_DIR` для пробной установки не клади внутрь клона, из которого ставишь: установка копирует папку саму в себя и не заканчивается.

Новый скилл или агент проверяй без установки, новой сессией в пробном репозитории вне папки набора: `MSYS_NO_PATHCONV=1 env -C <пробный репозиторий> claude -p "/<скилл>" --plugin-dir <папка набора> --setting-sources project --permission-mode acceptEdits --allowedTools "Skill" --output-format json`. Имя агента — с приставкой: `arrma:<имя>`. В папке, загруженной через `--plugin-dir`, `claude -p` отклоняет правки файлов («sensitive file»). Без `MSYS_NO_PATHCONV=1` Git Bash превращает `/<скилл>` в путь `C:/Program Files/Git/<скилл>`. Повторный прогон в том же пробном репозитории начинай с новой копии, а не с `git stash`: агент видит `git stash list` и пишет находку о нём.

Прогон `claude -p --plugin-dir <плагин>` оставляет папку `~/.claude/plugins/data/<имя плагина>-inline`: её создаёт Claude Code. Скажи о ней пользователю, сам не удаляй.

Требует ли команда подтверждения, проверяй запуском: та же команда `claude -p` с `--permission-mode default`, в ответе JSON — поле `permission_denials`. Отказы субагентов попадают в `permission_denials` не всегда (бывает ни одного, часть или все): полный список ищи по «Permission to use Bash has been denied» и «This command requires approval» в `~/.claude/projects/<папка проекта>/<id сессии>/subagents/agent-*.jsonl`.

Тесты хуков и скрипта релиза: `node --test` из корня набора (файлы `tests/**/*.test.js`, пакеты не нужны).

Релиз — только по просьбе пользователя, по порядку:
1. Новый номер в `version` в `.claude-plugin/plugin.json`: без него установленные с GitHub обновление не получат.
2. Раздел `## [X.Y.Z] - <дата тега>` в `CHANGELOG.md`: из него берётся текст релиза.
3. `claude plugin validate . --profile directory` и `node --test`.
4. Ручной прогон `claude -p` командой выше, один скилл и один агент `arrma:*`: в CI его нет.
5. Слияние в `main`, CI на `main` прошёл.
6. Тег `vX.Y.Z` на коммит `main` и его пуш: `.github/workflows/release.yml` создаёт GitHub Release. Тег не равен `version` или стоит не на `main` — workflow падает, релиза нет.
