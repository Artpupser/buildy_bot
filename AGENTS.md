## Launch project
use podman-compose driver

## Centralized Systems Ownership
Each project/package owns its centralized systems registry
in its nearest project-level AGENTS.md.

## Documentation/Audit/Logs Policy
Follow `.codex/skills/documentation-policy-skill/SKILL.md` for all development tasks
- Git: sole source of development history
- Graphify: architecture context and relationships
- Scalar: API reference generated from the canonical configuration schema in `src/config.ts`.
- Never duplicate configuration documentation. Define each option description once in the canonical schema and render it through Scalar and the editor. Do not copy descriptions into HTML, Markdown, another schema, or manually maintained OpenAPI files.
- Never generate release documentation automatically. It requires an explicit request and target version
- Keep final reports concise and in chat only
- Do not create documentation directories or snapshots
- Preserve existing documentation as read-only

## Developing OR Backend
Follow `.codex/skills/backend-skill/SKILL.md`

## Testing
Follow `.codex/skills/testing-skill/SKILL.md`
- Complete the entire specification before testing
- Reuse existing tests, fix all detected regressions, and avoid unnecessary test creation or repeated runs

## Image generation
- Don't generate new images! Only end caps!

## Conditions
- don't create README.md

## Centralized Systems
| Name | Purpose | Canonical path |
|------|---------|----------------|
| Конфигурация | Общая схема и проверка ссылок | `src/config.ts` |
| Форматы и архивы | Импорт и экспорт YAML, JSON, TOML и ZIP | `src/config-formats.ts`, `src/config-archive.ts` |
| Миграция ресурсов | Проверка и перенос привязок каналов и ролей по Discord ID | `src/guild-migrations.ts`, `src/state.ts` |
| Carl-bot | Проверка установленного приложения и подготовка параметров для официальной панели | `src/carl-bot.ts` |
| Локальная CLI | Проверка и преобразование конфигураций через Commander | `src/cli.ts` |
| Сборка сервера | Применение, отчёт по этапам, восстановление и очистка конфигурации сервера | `src/builder.ts`, `src/apply-progress.ts`, `src/guild-reset.ts` |
| Экспорт | Перенос структуры и настроек сервера в YAML | `src/export.ts` |
| Состояние | Привязка ключей и статического контента к объектам Discord | `src/state.ts` |
| Discord | Sapphire, композиция через TSyringe и slash-команды | `src/index.ts`, `src/env.ts`, `src/bot/`, `src/commands/` |
| Редактор и справочник | HTTP, локальная проверка YAML, OpenAPI для Scalar и загрузка ресурсов интерфейса | `src/editor.ts`, `src/editor-assets.ts` |
| Роли и разрешения | Наследование для бота и редактора, преобразование разрешений в маски Discord | `src/role-resolver.ts`, `src/roles.ts` |
| Типы каналов | Типы и доступные настройки для YAML, Discord и формы | `src/channels.ts` |
| Перетаскивание и предпросмотр | Перестановка списков, дерево каналов и полный предпросмотр сервера | `editor/reorder.js`, `editor/preview-tree.js`, `editor/server-preview.js` |
| Статический контент | Публикации, медиатека, расположение медиа и визуальный редактор постов | `src/static.ts`, `src/static-media.ts`, `src/post-layout.ts`, `editor/static-workspace.js` |
| Эмодзи | Общий выбор эмодзи в редакторе и разрешение ссылок в форматируемом тексте | `editor/emoji-picker.js`, `src/inline-emoji.ts` |
| Загрузка медиа | Оптимизация файлов по назначению при загрузке в редакторе | `src/media-optimize.ts`, `editor/media-upload.js` |
| GIF Tenor | Поиск и импорт из публичных страниц Tenor | `src/tenor.ts` |
| Черновик и промпт редактора | Временное сохранение YAML и подготовка промпта по текущей схеме | `editor/draft-cache.js`, `editor/ai-prompt.js` |
