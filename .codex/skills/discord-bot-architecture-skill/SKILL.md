---
name: discord-bot-architecture-skill
description: Architecture, file layout, feature design and refactoring rules for a TypeScript Sapphire and discord.js bot (slash commands, guild reconcile/apply, configuration formats, state ledger, web editor). Use for ANY change to the Discord bot code even if architecture is not mentioned - adding or changing slash commands or subcommands, interaction handlers, Discord resources (roles, channels, emojis, webhooks, AutoMod), config schema options, state/ledger, errors, permissions, rate limits - and for any refactor, file split, cleanup or structure review ("сделай архитектуру", "рефакторинг", "вынеси команды в файлы", "добавь команду/фичу в бота"). Use it before touching index.ts, builder.ts, structure.ts, settings.ts, state.ts, config.ts or editor.ts.
---

# Discord Bot Architecture

The project is a declarative server builder: a versioned config (desired state) is reconciled with a live guild (actual state); a ledger maps config keys to Discord IDs. Keep every concern under one owner, dependencies pointing inward, and Discord I/O at the edge.

## Workflow

1. Read the Centralized Systems table in the nearest project `AGENTS.md`. Find the canonical path for the concern and extend that owner. Never add a second owner for the same job.
2. Get context from Graphify if available, then read only the files you will change.
3. Place the code in a layer and a file using the sections below. Make the smallest change that fits.
4. Finish with the Definition of done.

## Code style: no comments

- Write no comments of any kind: no `//`, `/* */`, JSDoc, TODO, commented-out code, banner lines. Code and structure carry the meaning.
- Express intent through names, small functions, types and file boundaries. If a line seems to need a comment, rename or extract instead.
- When editing or moving code that contains comments, drop those comments. Do not strip untouched files unless asked.
- Avoid `@ts-ignore`; fix the type. Use a directive only when no typed alternative exists.
- Snippets in this skill follow the same rule.

## Layers (dependencies point inward only, no cycles)

| Layer | Owns | Files |
|---|---|---|
| Entry | env, client, wiring, shutdown; no logic | `index.ts`, `env.ts`, `bot/*` |
| Interface | command definitions, option parsing, replies, editor UI | `commands/*`, `editor.ts`, `editor/*.js` |
| Application | step order, per-guild lock, error translation | `builder.ts` |
| Domain | pure logic and the single schema; no Discord client, fs or network | `config.ts`, `role-resolver.ts`, `roles.ts`, `channels.ts`, `permission-labels.ts`, `inline-emoji.ts` |
| Adapters | the only code touching Discord REST, disk, external HTTP | `structure.ts`, `settings.ts`, `expressions.ts`, `static.ts`, `static-media.ts`, `export.ts`, `state.ts`, `files.ts`, `media-optimize.ts`, `tenor.ts`, `discord-permissions.ts` |

A lower layer never imports a higher one. Commands call `Builder`, never adapters directly. Logic shared by the bot and the editor lives in the domain layer and is imported by both.

## File layout

- `src/index.ts`, `src/bot/client.ts` and `src/bot/dependencies.ts` compose the application. Sapphire discovers the thin command adapter in `src/bot/pieces/commands/`, registers it globally or for `DISCORD_GUILD_ID`, and dispatches slash interactions. TSyringe provides the shared Builder instance. Keep the existing slash guards and transport adapters. Do not add a second registry or router.
- `src/commands/builder/` owns command definitions, option parsing and replies. Each subcommand lives in its own file. Its group index lists subcommands and supplies the Sapphire registration definition.
- `src/builder.ts` owns reconciliation, progress and ordering. `src/guild-migrations.ts` plans migration using current Discord objects. `src/state.ts` persists validated bindings and saved config together in the per-guild lock.
- `src/config.ts` is the canonical Zod schema and cross-reference validator. `src/config-formats.ts` handles YAML, JSON and TOML. `src/config-archive.ts` wraps them in bounded ZIP import/export. Command attachments, editor HTTP routes and the Commander CLI reuse both modules.
- `src/carl-bot.ts` checks whether Carl-bot is installed and supplies instructions for its official dashboard. Keep Builder’s native moderation and Carl-bot configuration separate.
- Keep existing domain and adapter files at their canonical paths in AGENTS.md. Move code only when ownership changes or a genuine split is needed.

## Core rules

- **One config source.** The Zod schema in `src/config.ts` defines types (`z.infer`), validation, editor metadata and the OpenAPI rendered by Scalar. Write each option description once there; never copy it into HTML, Markdown, another schema or a hand-written OpenAPI file.
- **Idempotent reconcile.** Fetch live state, diff against desired config, change only differences. Re-running `apply` or `restore` is safe. Resolve objects through `Ledger.find/id/bind`; once bound, IDs are identity, not names.
- **Per-guild serialization.** Every guild mutation runs inside `GuildStateStore.run`. Never touch or save the ledger outside it.
- **State owned by `state.ts`.** Atomic write (tmp + rename), versioned schema, migrations only there.
- **Thin commands.** No Discord resource logic in command files; push it to `Builder` or an adapter.
- **Errors at the boundary.** Map known Discord codes in adapters by extending `withDiscordPermissions`; define each repeated hint once. Command layer returns one short Russian message, never stack traces, tokens or payloads. Keep the cause with `new Error(message, { cause })`.
- **Interactions.** Defer within 3 seconds, ephemeral for admin tools, re-check permissions in the handler (`setDefaultMemberPermissions` is only a UI default), `allowedMentions: { parse: [] }`, truncate replies to Discord limits.
- **REST.** Use the discord.js REST queue; no manual sleeps or retry loops. Fetch state once up front, bound concurrency, pass an audit reason on every mutation. Convert permissions to masks only in `roles.ts`.
- **Least privilege.** Keep intents minimal (`Guilds`). A new intent, permission or scope needs a stated reason.
- **Untrusted input.** Size limits, host allow-lists and mime checks go through `files.ts` and `media-optimize.ts`. Token only from env, never logged or exported.
- **TypeScript.** Strict, no `any`, `as const` tables with derived types, discriminated unions, `readonly` and `#private`, ESM imports with `.js` suffix.
- **Small units.** More than one reason to change, a file beyond about 300 lines, or a function beyond about 50 lines is a split candidate; split along layer and ownership boundaries.
- **User-facing text** stays Russian and near the boundary.

When adding a file format, extend the shared codec only. When adding an archive member, validate the expanded size, safe filename and duplicate names before consuming it. Preserve explicit nulls when the source format has no native null.

Treat resource migrations as identity changes, not recreation. Validate Discord IDs, existing bindings, resource types and duplicate targets before mutation. Keep the same Discord objects and preserve tracked post references when a channel key changes. Use live export IDs only on their source server.

## Checklists

New config option: schema field with description and editor metadata in `config.ts` -> reference validation in `materializeConfig` if it links to other keys -> apply in the owning adapter, idempotent -> export in `export.ts` so export and apply round-trip -> editor and Scalar pick it up from the schema.

New subcommand: file in `commands/<group>/` -> register in the group `index.ts` -> typed option parsing with early Russian errors -> one `Builder` call -> reply.

New Discord resource kind: add to `BindingKind` in `state.ts` (bump version and migrate there if the stored shape changes) -> `fetchX` and `applyX(guild, config, ledger)` in one adapter using `ledger.find/bind` -> wrap permission-sensitive calls in `withDiscordPermissions` with the exact missing permission in the hint -> place the step in the `Builder` order after its dependencies (roles before channels, emoji before text that renders them) -> export path -> audit reason on every mutation.

New editor feature: shared behavior goes to domain code imported by both sides; reuse the shared mechanisms from the registry (reorder, preview-tree, emoji picker, media upload, draft cache); labels and descriptions come from the schema.

## Refactoring

Behavior stays identical; a refactor that changes behavior is a separate change. One structural move per step, imports fixed immediately, no speculative abstractions, dead code removed. Reuse existing tests as the safety net.

| Smell | Move |
|---|---|
| `process.env` outside the entry | parse once in `env.ts`, pass typed config |
| handler holds Discord logic | push down to `Builder` or an adapter |
| one file mixes fetch, apply, export of a family | split by responsibility |
| same Discord error try/catch repeated | extend `withDiscordPermissions` |
| same hint string repeated | define once beside its wrapper |
| domain function takes `Guild` or calls REST | take plain data; call Discord in the adapter |
| logic duplicated in `editor/*.js` | move to a domain module both import |
| option description copied outside `config.ts` | delete the copy; render from schema |
| long phase-by-phase function | named phase functions or a step list |

Before splitting the reconciliation sequence, preserve stage order, per-guild locking and the two channel passes around enabling COMMUNITY. Split resource adapters along ownership boundaries as they grow.

## AGENTS.md compliance and Definition of done

- Placement follows the layer table; no new import cycle; no second owner for an existing concern.
- Update the nearest `AGENTS.md` registry only when a canonical path or ownership changed.
- Tests follow `.codex/skills/testing-skill/SKILL.md`: finish the whole change first, reuse existing tests, fix regressions, no unnecessary new tests or repeated runs. Type-check once at the end.
- Development checks use `pnpm build`, `pnpm test` (Vitest) and `pnpm lint` (Biome). Documentation, audit and logs follow `.codex/skills/documentation-policy-skill/SKILL.md`.
- Run the project with `podman-compose`.
- Do not create `README.md`, documentation directories, snapshots or release notes; leave existing documentation untouched; do not generate images.
- Final report is short and only in chat: what changed, why, risks or leftovers.