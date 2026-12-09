# Equicord → Sunbird (Discord Phoenix) Compatibility Shim

A compatibility shim and starter plugin set for porting [Equicord](https://github.com/Equicord/Equicord) / Vencord plugins to **Discord Phoenix** via [Sunbird](https://github.com/sunbird-tools/sunbird).

## Why a direct 1:1 port isn't possible

**Discord Phoenix** is Discord's native Rust client built on **GPUI** (no Electron, Chromium, DOM, React, or Webpack).

- **Equicord (`Equicord/Equicord`)** is built around Chromium/Electron: Webpack module scanning (`@webpack`), React component patching (`patches`), Flux store interception, and CSS/DOM injection.
- **Sunbird (`sunbird-tools/sunbird`)** injects into Discord Phoenix, embeds **QuickJS**, and exposes a sandboxed `phoenix` TypeScript API (`crates/runtime/phoenix.d.ts`).

This repository provides a shim (`src/shim/`) over `phoenix.*` and ports Equicord plugins that rely on message interception, slash commands, settings, storage, gateway events, or Discord REST calls.

## API Compatibility Matrix

| Equicord / Vencord API | Sunbird (`phoenix.*`) Mapping | Status |
|---|---|---|
| `@utils/types` (`definePlugin`) | Runs `start()`, registers `commands`, hooks `stop()` to `phoenix.onUnload`, warns on `patches`/`flux` | Supported (without `patches`) |
| `@api/Settings` (`definePluginSettings`) | `phoenix.settings.define` + `phoenix.storage` fallback | Supported (`BOOLEAN`, `STRING`, `NUMBER`, `SLIDER`, `SELECT`) |
| `@api/DataStore` | `phoenix.storage` (`get`, `set`, `delete`, `keys`) | Supported |
| `@api/Commands` | `phoenix.commands.register` | Supported (maps `ctx.options` or raw `args`) |
| `@api/MessageEvents` (pre-send) | `phoenix.messages.onSend` | Supported (sync listeners only) |
| `@utils/Logger` | `phoenix.log` | Supported |
| Themes / CSS variables | `phoenix.themes` (`.theme.css` / `.theme.json` tokens) | Supported on Desktop Phoenix |
| Gateway events (`flux`) | `phoenix.on(phoenix.gateway.*)` / `phoenix.hook(...)` | Manual rewrite per plugin |
| Discord REST / session | `phoenix.discord` (`get`, `post`, `put`, `patch`, `delete`, `me`) | Manual rewrite per plugin |
| Local cache queries | `phoenix.stores.sql(...)` | Manual rewrite per plugin |
| `@webpack`, `patches`, React/JSX, arbitrary DOM/CSS | None in QuickJS | **Not portable in JS** — requires Rust/GPUI hooks in Sunbird `crates/runtime` |

## Ported Starter Plugins (`src/plugins/`)

1. **`clearURLs`** (`@permissions messages`) — strips tracking query parameters (`utm_*`, `fbclid`, `gclid`, `igshid`, `si`, etc.) before sending.
2. **`textReplace`** (`@permissions messages`) — applies JSON-configured find/replace or regex rules before sending.
3. **`greentext`** (`@permissions messages`) — wraps `>` lines in green ```` ```ansi ```` blocks before sending.
4. **`moreCommands`** — registers `/shrug`, `/tableflip`, `/unflip`, `/lenny`, and `/mock`.

## Setup & Build

### Prerequisites
- [Node.js](https://nodejs.org/) (18+)
- [Git](https://git-scm.com/)
- [Sunbird](https://github.com/sunbird-tools/sunbird) installed for Discord Phoenix

### Build & Typecheck

```sh
npm install
npm run typecheck
npm run build
```

Built single-file plugin bundles are written to `dist/*.js`. Copy them into your Sunbird plugins directory (on Windows: `%LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins`).

### Windows Helper Script

```powershell
# Clone upstream sunbird + Equicord into vendor/, sync types/phoenix.d.ts, typecheck, and build
.\scripts\setup-and-verify.ps1 -CloneUpstreams

# Also copy built dist/*.js plugins to %LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins
.\scripts\setup-and-verify.ps1 -CloneUpstreams -InstallToSunbird
```

> **Note:** `types/phoenix.d.ts` is synced from `sunbird-tools/sunbird` (`crates/runtime/phoenix.d.ts`). Running `-CloneUpstreams` refreshes it against the latest upstream Sunbird commit before running `npm run typecheck` and `npm run build`.
