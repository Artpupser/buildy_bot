<div align="center">

# 🤖 Buildy Bot

![Discord](https://img.shields.io/badge/Discord.js-black?style=for-the-badge&logo=discord&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-black?style=for-the-badge&logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-black?style=for-the-badge&logo=nodedotjs&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-black?style=for-the-badge&logo=pnpm&logoColor=white)
![React](https://img.shields.io/badge/React-black?style=for-the-badge&logo=react&logoColor=white)
![License](https://img.shields.io/badge/MIT-black?style=for-the-badge&logo=mit&logoColor=white)

#### [Buildy Bot](https://github.com/Artpupser/buildy_bot) - Fast configuration and restore discord server, through TOON with AI 🎯

<img src="https://github.com/Artpupser/buildy_bot/blob/main/assets/banner.jpg" alt="Buildy Bot - fast configuration discord server" style="border-radius: 20px; max-height: 500px">

</div>

---

## 📎 Navigation

- [✨ Features](#-features)
- [🚀 Installation](#-installation)
- [🧵 Usage](#-usage)
- [📦 Dependencies](#-dependencies)
- [🗃️ Devlog](#devlog)
- [⚖️️ License](#-license)

## ✨️ Features

<div align="center">

| 🏆 Feature | 📝 Description |
| --- | --- |
| **Server Configuration** | Export, validate, plan, apply, restore, and reset Discord server configuration. |
| **Multiple Formats** | Import and export YAML, JSON, TOML, TOON, and KDL, with ZIP archive support. |
| **Resource Mapping** | Match Discord resources by ID and name when transferring configurations. |
| **Web Editor** | Edit configurations in a browser with server preview, drafts, and schema reference. |
| **Bot, CLI, and Web** | Use the same configuration system through Discord slash commands, a local CLI, or the editor. |

</div>

## 🚀 Installation

Requires Node.js 24 or newer, pnpm 12, Podman Compose, and a Discord application with a bot token.

## 🧵 Usage

Install dependencies and build the project:

```bash
pnpm install --frozen-lockfile
pnpm build
```

Create `.env` in the project root and set the bot token:

```dotenv
DISCORD_TOKEN=your-discord-bot-token
# Optional: register commands only in this guild
DISCORD_GUILD_ID=123456789012345678
```

Start the bot with Podman Compose:

```bash
podman-compose up -d --build bot
```

Builder data is stored in the `builder-data` volume. Start the web editor with the `editor` profile:

```bash
podman-compose --profile editor up -d --build
```

The editor is available at `http://127.0.0.1:8080`. Set `BUILDER_EDITOR_PORT` to change the host port. After building, run the bot locally with `pnpm start` or the editor with `pnpm editor`.

### 🤖 Discord Commands

Commands are available as `/builder` subcommands:

| Command | Description |
| --- | --- |
| `/builder validate` | Validate a configuration and its referenced files. |
| `/builder plan` | Preview planned changes without applying them. |
| `/builder apply` | Apply a configuration to the server. |
| `/builder restore` | Reapply the saved configuration. |
| `/builder export` | Export the current server state. |
| `/builder export-saved` | Download the latest saved configuration. |
| `/builder ids` | Export channel and role IDs in TOON format. |
| `/builder reset` | Delete server resources and reset settings; requires confirmation. |

Attach a configuration and its referenced Markdown files to `validate`, `plan`, and `apply`. Commands that modify the server require the appropriate Discord permissions.

### 🧰 CLI

After building, run the CLI from the project root:

```bash
pnpm cli -- --help
```

The CLI validates and converts configuration files. Run `--help` to see available commands and options.

## 📦 Dependencies

Built with TypeScript, Node.js, discord.js, React, and Mantine. Configuration formats include YAML, JSON, TOML, TOON, and KDL; ZIP archives can include related media files. The web editor's schema reference is generated from the shared configuration schema.

## 🗃️ Devlog

### 0.1.0

* Initial Buildy Bot release.
* Added Discord bot commands, configuration CLI, and web editor.
* Added configuration validation, migration, import, export, and server preview.

## ⚖️ License

This project is licensed under the **MIT License**.
