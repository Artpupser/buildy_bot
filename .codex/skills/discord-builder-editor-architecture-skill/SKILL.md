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
├── src/
│   ├── main.tsx
│   ├── app/                 React composition, navigation and shell
│   ├── core/                Editor contracts and schema types
│   ├── modules/
│   │   ├── workspace/      File workflow, dialogs, draft state and resource forms
│   │   └── carl-bot/       Carl-bot handoff and local TagScript preview
│   ├── infrastructure/    HTTP and IndexedDB
│   ├── interfaces/        Bridge to existing specialized browser widgets
│   └── shared/            Reusable styles and view utilities
└── legacy/                 Existing form, media, emoji and server-preview widgets
```

- Compose the entry through MantineProvider. Prefer Mantine components and hooks for controls, dialogs and interaction state. Import individual Tabler icons from `@tabler/icons-react`. Use strict TypeScript for new modules.
- Module UI owns its form and transient state. Call HTTP and IndexedDB through infrastructure modules. Keep non-React widgets behind the interface bridge. Migrate one specialized widget at a time and preserve its editing behavior, keyboard access and data handling.
- The backend Zod schema in `src/modules/configuration/schemas/config.schema.ts` defines configuration fields and descriptions. Use `/openapi.json` for descriptions and reusable options. Use the existing backend routes for validation, conversion and ZIP. Keep YAML comments and unrelated values when editing individual paths.
- The Carl-bot catalog lives in the shared resource module. Save handoff drafts with the configuration. The local TagScript preview runs an explicit set of pure parsers and sample values. Keep Discord actions and Carl-bot commands in the official panel or client.
- Preserve the IndexedDB draft namespace when changing the frontend. Vite builds browser assets into `dist/editor-ui`, served by the editor HTTP interface. Keep runtime asset routes stable while their consumers remain.
- Verify with `pnpm build`, `pnpm test`, and the affected browser flows. Launch the editor through Podman Compose.
