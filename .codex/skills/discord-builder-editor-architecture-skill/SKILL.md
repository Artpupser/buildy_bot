---
name: discord-builder-editor-architecture-skill
description: Use when changing the Discord Builder web editor, including React screens, Mantine controls, configuration editing, Carl-bot TagScript, or browser assets.
---

# Discord Builder Editor

```text
editor/
├── index.html
├── tsconfig.json
├── vite.config.ts
└── src/
    ├── main.tsx
    ├── app/               React composition, navigation and shell
    ├── core/              Editor contracts and schema types
    ├── modules/
    │   ├── configuration/ Resource forms, trees, media and previews
    │   ├── workspace/     File workflow, dialogs and draft state
    │   └── carl-bot/      Carl-bot handoff and local TagScript preview
    ├── infrastructure/   HTTP and IndexedDB
    └── shared/            Reusable styles and view utilities
```

- Compose the entry through MantineProvider. Prefer Mantine components and hooks for controls, dialogs and interaction state. Import individual Tabler icons from `@tabler/icons-react`. Use strict TypeScript for new modules.
- Module UI owns its form and transient state. Call HTTP and IndexedDB through infrastructure modules. Compose resource controls as React components and retain keyboard access alongside pointer interactions.
- The backend Zod schema in `src/modules/configuration/schemas/config.schema.ts` defines configuration fields and descriptions. Use `/openapi.json` for descriptions and reusable options. Use the existing backend routes for validation, conversion and ZIP. Keep YAML comments and unrelated values when editing individual paths.
- The Carl-bot catalog lives in the shared resource module. Save handoff drafts with the configuration. The local TagScript preview runs an explicit set of pure parsers and sample values. Keep Discord actions and Carl-bot commands in the official panel or client.
- Preserve the IndexedDB draft namespace when changing the frontend. Vite builds browser assets into `dist/editor-ui`, served by the editor HTTP interface. Keep runtime asset routes stable while their consumers remain.
- Verify with `pnpm build`, `pnpm test`, and the affected browser flows. Launch the editor through Podman Compose.
