## Launch project
use podman-compose driver

## Centralized Systems Ownership
Each project/package owns its centralized systems registry
in its nearest project-level AGENTS.md.

## Documentation/Audit/Logs Policy
Follow `.codex/skills/documentation-policy-skill/SKILL.md` for all development tasks
- Git: sole source of development history
- Graphify: architecture context and relationships
- Scalar: API reference generated from the canonical configuration schema in `src/modules/configuration/schemas/config.schema.ts`.
- Never duplicate configuration documentation. Define each option description once in the canonical schema and render it through Scalar and the editor. Do not copy descriptions into HTML, Markdown, another schema, or manually maintained OpenAPI files.
- Never generate release documentation automatically. It requires an explicit request and target version
- Keep final reports concise and in chat only
- Do not create documentation directories or snapshots
- Preserve existing documentation as read-only

## Developing OR Backend
Follow `.codex/skills/discord-bot-architecture-skill/SKILL.md`

## Editor
Follow `.codex/skills/discord-builder-editor-architecture-skill/SKILL.md` for web editor changes.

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
| Конфигурация | Общая схема, нормализация и проверка ссылок | `src/modules/configuration/` |
| Форматы и архивы | Импорт и экспорт YAML, JSON, TOML, TOON, KDL и ZIP | `src/shared/constants/config-formats.ts`, `src/shared/utils/config-codec.ts`, `src/modules/configuration/config.parser.ts`, `src/modules/configuration/config.archive.ts` |
| Сопоставление ресурсов | Выгрузка и подстановка Discord ID по именам, привязка объектов при применении | `src/modules/configuration/migrations/`, `src/modules/state/` |
| Carl-bot | Каталог модулей, проверка приложения, черновики для панели и TagScript | `src/modules/resources/features/carl-bot.ts`, `src/modules/resources/features/carl-catalog.ts`, `editor/src/modules/carl-bot/` |
| Локальная CLI | Проверка и преобразование конфигураций через Commander | `src/interfaces/cli/index.ts` |
| Сборка сервера | Применение, отчёт по этапам, восстановление и очистка конфигурации сервера | `src/modules/builder/builder.service.ts`, `src/core/types/apply-progress.ts`, `src/modules/builder/use-cases/reset.ts` |
| Планирование и исполнение | Зависимости этапов и порядок применения | `src/core/engine/` |
| Снимок сервера | Чтение текущих каналов, ролей и настроек | `src/modules/snapshots/` |
| Экспорт | Перенос структуры и настроек сервера в YAML | `src/modules/builder/use-cases/export.ts` |
| Состояние | Привязка ключей и статического контента к объектам Discord | `src/modules/state/` |
| Discord | Sapphire, композиция через TSyringe и slash-команды | `src/main.ts`, `src/app/`, `src/infrastructure/discord/`, `src/interfaces/bot/` |
| Редактор и справочник | React и Mantine, HTTP, проверка конфигов и Scalar | `editor/src/`, `src/interfaces/web/` |
| Роли и разрешения | Наследование для бота и редактора, преобразование разрешений в маски Discord | `src/modules/resources/roles/role-resolver.ts`, `src/modules/resources/permissions/permission-masks.ts` |
| Типы каналов | Типы и доступные настройки для YAML, Discord и формы | `src/modules/resources/channels/` |
| Перетаскивание и предпросмотр | Перестановка списков, дерево каналов и полный предпросмотр сервера | `editor/src/modules/configuration/ResourceTree.tsx`, `editor/src/modules/configuration/ResourceEditor.tsx` |
| Статический контент | Публикации, медиатека, расположение медиа и визуальный редактор постов | `src/modules/resources/webhooks/post.resource.ts`, `src/modules/resources/webhooks/static-media.ts`, `src/modules/resources/webhooks/post-layout.ts`, `src/modules/resources/channels/post-channel-references.ts`, `editor/src/modules/configuration/PostEditor.tsx`, `editor/src/modules/configuration/DiscordPreview.tsx` |
| Эмодзи | Общий выбор эмодзи в редакторе и разрешение ссылок в форматируемом тексте | `editor/src/modules/configuration/EmojiPicker.tsx`, `src/modules/resources/emojis/inline-emoji.ts` |
| Загрузка медиа | Оптимизация файлов по назначению при загрузке в редакторе | `src/infrastructure/filesystem/media-optimize.ts`, `src/shared/constants/media-profiles.ts`, `editor/src/modules/configuration/MediaField.tsx` |
| GIF Tenor | Поиск и импорт из публичных страниц Tenor | `src/infrastructure/http/tenor.ts` |
| Черновик и промпт редактора | Временное сохранение YAML и подготовка промпта по текущей схеме | `editor/src/infrastructure/drafts.ts`, `editor/src/modules/workspace/ai-prompt.ts` |
