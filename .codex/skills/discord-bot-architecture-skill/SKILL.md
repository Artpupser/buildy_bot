---
name: discord-bot-architecture-skill
description: Use for Builder bot or editor changes involving Discord resources, commands, configuration, migration, persistence, or architecture. Follow the module layout and reconciliation guarantees in this skill.
---

# Discord Bot Architecture

Builder reconciles a versioned configuration with a live Discord guild. Read the centralized systems table in AGENTS.md before choosing an owner. Reuse an existing module for each responsibility.

## File layout

```text
src/
├── main.ts
├── app/
│   ├── bootstrap.ts
│   ├── container.ts
│   └── env.ts
├── core/
│   ├── engine/
│   │   ├── builder.engine.ts
│   │   ├── planner.ts
│   │   ├── executor.ts
│   │   ├── reconciler.ts
│   │   └── dependency-graph.ts
│   ├── contracts/
│   │   ├── resource.interface.ts
│   │   ├── provider.interface.ts
│   │   └── operation.interface.ts
│   ├── errors/
│   └── types/
├── modules/
│   ├── builder/
│   │   ├── builder.service.ts
│   │   ├── guild-reconciliation.ts
│   │   └── use-cases/
│   │       ├── apply.ts
│   │       ├── plan.ts
│   │       ├── validate.ts
│   │       ├── restore.ts
│   │       ├── export.ts
│   │       └── reset.ts
│   ├── configuration/
│   │   ├── config.loader.ts
│   │   ├── config.parser.ts
│   │   ├── config.validator.ts
│   │   ├── config.normalizer.ts
│   │   ├── config.archive.ts
│   │   ├── schemas/
│   │   └── migrations/
│   ├── resources/
│   │   ├── channels/
│   │   ├── categories/
│   │   ├── roles/
│   │   ├── permissions/
│   │   ├── settings/
│   │   ├── onboarding/
│   │   ├── automod/
│   │   ├── features/
│   │   ├── emojis/
│   │   ├── stickers/
│   │   ├── webhooks/
│   │   └── widgets/
│   ├── state/
│   │   ├── state.service.ts
│   │   ├── state.repository.ts
│   │   └── state.types.ts
│   └── snapshots/
│       ├── snapshot.service.ts
│       └── snapshot.repository.ts
├── infrastructure/
│   ├── discord/
│   │   ├── client.ts
│   │   ├── discord.provider.ts
│   │   ├── capabilities.ts
│   │   ├── rate-limiter.ts
│   │   └── adapters/
│   ├── persistence/
│   ├── filesystem/
│   ├── queue/
│   ├── logging/
│   └── http/
├── interfaces/
│   ├── bot/
│   │   ├── commands/
│   │   │   ├── apply.ts
│   │   │   ├── plan.ts
│   │   │   ├── validate.ts
│   │   │   ├── restore.ts
│   │   │   └── export.ts
│   │   ├── pieces/commands/
│   │   ├── listeners/
│   │   ├── preconditions/
│   │   └── presenters/
│   ├── cli/
│   └── web/
└── shared/
    ├── constants/
    ├── utils/
    └── types/
```

- **Composition.** `main.ts` calls bootstrap. TSyringe owns the shared Builder instance. Read environment variables in `app/env.ts`. Sapphire loads the command piece under `interfaces/bot/pieces/commands/` and registers commands globally or for `DISCORD_GUILD_ID`.
- **Interfaces.** Each bot subcommand has a file in `interfaces/bot/commands/` and registration in its `index.ts`. Keep authorization and replies in preconditions and presenters. The Commander CLI and the web editor consume the same configuration modules as the bot.
- **Engine.** Keep Discord and file I/O outside `core/`. Builder use cases assemble operations. The planner orders them by dependency, and the executor runs them sequentially and reports progress. Preview the same plan without executing operations or persisting new state.
- **Resources.** A resource module owns its reconciliation, permissions, and any resource-specific Discord calls. Keep shared Discord transport, error handling and capabilities in `infrastructure/discord/`. Use the discord.js REST queue. Observe rate limits through the SDK.
- **Configuration.** Keep a single Zod schema in `modules/configuration/schemas/config.schema.ts`. The editor OpenAPI document and configuration types derive from it. Describe each option once. The parser owns YAML, JSON and TOML, and the archive module wraps the formats in bounded ZIP import/export.
- **State and snapshots.** The state service serializes operations per guild. The repository persists versioned state atomically. Snapshot services read live Discord objects for planning, application, and export. Keep the existing data volume and managed object identities across layout changes.

## Reconciliation guarantees

- Diff live state before updating resources. Bind renamed roles and channels by Discord ID, validate types and duplicate targets before mutation, and preserve tracked post references when a channel key changes.
- Preserve the dependency order around Community settings. Base channels must be available before enabling Community. Community channel types can be reconciled afterwards. Preserve role and emoji ordering before dependent content.
- Wrap permission-sensitive operations in the centralized Discord error handler. Keep original causes, use audit reasons and return concise Russian messages. Never expose tokens or API payloads.
- Defer interactions within three seconds. Keep replies ephemeral, repeat the administrator check at runtime, suppress mentions, and enforce Discord reply limits.
- Validate attachment sizes, hosts and filenames at the transport boundary. Bound expanded ZIP size before consuming entries.
- Use strict TypeScript and ESM imports with `.js` suffixes. Express intent through names, types and structure. Remove comments from code that is edited or moved.

## Verification

Follow the repository testing and documentation skills. Update AGENTS.md when a canonical owner changes. Verify `pnpm build`, `pnpm test`, `pnpm lint`, and the affected Podman Compose entry points. Keep development history in Git.
