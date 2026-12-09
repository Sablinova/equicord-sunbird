# Equicord → Sunbird (Discord Phoenix) Compatibility Shim

A compatibility shim and **30 ported Equicord / Vencord plugins** for **Discord Phoenix** via [Sunbird](https://github.com/sunbird-tools/sunbird).

## Easy Install (No Coding Required)

> Prerequisite: Install [Sunbird](https://github.com/sunbird-tools/sunbird) for Discord Phoenix first.

### Option 1 — In-App Sunbird Repository (Easiest, All Platforms)
Works on Windows, macOS, Linux, Android, and iOS with automatic updates:
1. Open Discord Phoenix → **Settings → Sunbird → Repositories**.
2. Add:
   ```text
   Sablinova/equicord-sunbird
   ```
3. Browse and toggle/install any plugin directly inside Discord.

### Option 2 — Windows GUI Installer
Opens a checklist UI to pick plugins, verify SHA-256 checksums, and install them straight into `%LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins`:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/Sablinova/equicord-sunbird/main/scripts/gui-installer.ps1 | iex"
```

### Option 3 — Web Catalog & Manual Download
- Browse, search, and copy individual plugin URLs on the [Plugin Catalog](https://sablinova.github.io/equicord-sunbird/) (or download `equicord-sunbird-plugins.zip` from [Latest Release](https://github.com/Sablinova/equicord-sunbird/releases/latest)).
- Copy the `.js` files you want into `%LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins` (or install from URL inside **Settings → Sunbird**).

> Note: Upstream Sunbird already ships built-in plugins such as `clear-urls` and `text-replace` (see [AUDIT.md](AUDIT.md)); avoid enabling duplicate pairs at the same time.

---

## Why a direct 1:1 Equicord port isn't possible

**Discord Phoenix** is Discord's native Rust client built on **GPUI** (no Electron, Chromium, DOM, React, or Webpack).

- **Equicord (`Equicord/Equicord`)** is built around Chromium/Electron: Webpack module scanning (`@webpack`), React component patching (`patches`), Flux store interception, and CSS/DOM injection.
- **Sunbird (`sunbird-tools/sunbird`)** injects into Discord Phoenix, embeds **QuickJS**, and exposes a sandboxed `phoenix` TypeScript API (`crates/runtime/phoenix.d.ts`).

This repository provides a compatibility shim (`src/shim/`) over `phoenix.*`, **30 ported Equicord plugins** (`src/plugins/`), and an automated audit of all 376 upstream Equicord plugins in [AUDIT.md](AUDIT.md).

## API Compatibility Matrix

| Equicord / Vencord API | Sunbird (`phoenix.*`) Mapping | Status |
|---|---|---|
| `@utils/types` (`definePlugin`, `makeRange`) | Runs `start()`, registers `commands`, hooks `onBeforeMessageSend` / `onBeforeMessageEdit` / `flux`, cleans up in `phoenix.onUnload` | Supported (skips `patches`) |
| `@api/Settings` (`definePluginSettings`, `Settings`) | `phoenix.settings.define` + `phoenix.storage` override cache | Supported (`BOOLEAN`, `STRING`, `NUMBER`, `SLIDER`, `SELECT`) |
| `@api/DataStore` | `phoenix.storage` (`get`, `set`, `delete`, `keys`) | Supported |
| `@api/Commands` (`sendBotMessage`, `findOption`) | `phoenix.commands.register` + `phoenix.messages.addLocal` / `phoenix.discord.post` | Supported |
| `@api/MessageEvents` (pre-send & pre-edit) | `phoenix.messages.onSend` & `phoenix.discord.onRequest` (`PATCH`) | Supported (sync pre-send; `discord` perm for pre-edit) |
| `@api/Notifications` | `phoenix.ui.notify` | Supported |
| `@utils/clipboard`, `@utils/discord`, `@utils/misc` | `phoenix.ui.copy`, `phoenix.ui.toast`, `phoenix.discord.post`, `phoenix.sleep`, pure-JS UTF-8 Base64 | Supported |
| `@webpack/common` (`RestAPI`, `StoreReaders`) | `phoenix.discord` & `phoenix.stores.sql` (`cache.sqlite` JSON tables) | Supported |
| `@utils/Logger` | `phoenix.log` | Supported |
| Themes / CSS variables | `phoenix.themes` (`.theme.css` / `.theme.json` tokens) | Supported on Desktop Phoenix |
| `@webpack`, `patches`, React/JSX, DOM/CSS, Canvas, WebAudio | None in QuickJS | **Not portable in JS** — requires Rust/GPUI hooks in Sunbird `crates/runtime` or `phoenix.native` |

## Ported Plugins (`src/plugins/` — 30 plugins)

### Message Modifiers & Chat Formatting
- **`atSomeone`** — replaces `@someone` with a random cached guild member or DM user mention (`messages`, `gateway`, `discord`)
- **`clearURLs`** — strips tracking query parameters from outgoing links (`messages`)
- **`greentext`** — wraps `>` lines in green ```` ```ansi ```` codeblocks (`messages`)
- **`ingtoninator`** — suffixes `ington` to a random word with a composer toggle button (`messages`)
- **`normalizeMessageLinks`** — strips `canary.` / `ptb.` from Discord message links on send/edit and adds a `"Copy Normalized Link"` message action (`messages`, `discord`, `gateway`)
- **`polishWording`** — fixes contractions, capitalization, and punctuation while preserving codeblocks (`messages`)
- **`sedEnhanced`** — edits or deletes your last message via `s/find/replace/flags` (`messages`, `discord`, `gateway`)
- **`signature`** — appends configurable footer text with `/signature` command and composer toggle (`messages`)
- **`splitLargeMessages`** — splits oversized messages into chunks honoring rate limits/slowmode (`messages`, `discord`, `gateway`)
- **`talkInReverse`** — reverses outgoing messages with a composer toggle button (`messages`)
- **`textReplace`** — applies JSON find/replace or regex rules to outgoing messages (`messages`)
- **`unindent`** — trims shared leading indentation from fenced codeblocks on send and edit (`messages`, `discord`)
- **`writeUpperCase`** — capitalizes the first letter of each sentence while skipping blocked prefixes (`messages`)

### Slash Commands & Automation
- **`friendInvites`** — `/create-friend-invite`, `/view-friend-invites`, `/revoke-friend-invites` (`discord`, `messages`)
- **`googleThat`** — `/googlethat` search link command with 10 search engines and custom URL support
- **`moreCommands`** — `/choose`, `/rolldice`, `/flipcoin`, `/ask`, `/randomnumber`, `/wordcount`, `/countdown`, `/ping`, `/echo`, `/mock`, `/slap`, `/freaky`, `/morse`, `/uwuify`, `/randomanimal`, `/nekos`, 27 kaomoji commands, plus `uwuEveryMessage` (`messages`, `discord`, `http`)
- **`scheduledMessages`** — `/schedule`, `/scheduled-list`, `/scheduled-cancel` using persisted jobs and `phoenix.sleep` (`messages`, `discord`)

### Context Menus, Message Actions, Accessories & Notifications
- **`baseDecoder`** — `"Decode Base64"` message action with a QuickJS-safe UTF-8 Base64 decoder and native sheet viewer
- **`bypassStatus`** — right-click user/channel/guild `"Toggle Status Bypass"` and notifications while in DND (`gateway`, `discord`, `hooks`)
- **`copyProfileColors`** — `"Copy Profile Colors"` user menu action fetching profile gradient hex colors (`discord`)
- **`copyUserMention`** — `"Copy User Mention"` (`<@id>`) user menu action
- **`copyUserURLs`** — `"Copy User URL"` user menu action
- **`messageNotifier`** — notifications when specific user IDs send a message (`gateway`)
- **`pingNotifications`** — customizable mention and DM notifications (`gateway`, `discord`)
- **`repeatMessages`** — `"Repeat Message"` and `"Repeat and Reply"` message actions (`discord`)
- **`replyPingControl`** — hooks `messageCreate` to whitelist or blacklist reply pings (`gateway`, `discord`)
- **`stickerBlocker`** — `"Toggle Block Sticker"` action and gateway sticker filtering (`gateway`)
- **`toneIndicators`** — renders tone indicator meanings (`/j`, `/srs`, `/gen`, etc.) below messages
- **`unitConverter`** — converts metric/imperial units in messages via accessory and `"Convert Units"` sheet action
- **`voiceChatUtils`** — `"Voice Tools"` channel menu submenu (`Copy Voice Mentions`, `Mute All`, `Unmute All`, `Deafen All`, `Undeafen All`, `Disconnect All`) (`gateway`, `discord`)

## Building From Source

### Prerequisites
- [Node.js](https://nodejs.org/) (18+)
- [Git](https://git-scm.com/)
- [Sunbird](https://github.com/sunbird-tools/sunbird) installed for Discord Phoenix

### Build, Typecheck & Test

```sh
npm install
npm run typecheck
npm run build
npm test
```

### Windows Helper Script

```powershell
# Clone upstream sunbird + Equicord into vendor/, sync types/phoenix.d.ts, typecheck, and build
.\scripts\setup-and-verify.ps1 -CloneUpstreams

# Also copy built dist/*.js plugins to %LOCALAPPDATA%\DiscordPhoenix\sunbird\plugins
.\scripts\setup-and-verify.ps1 -CloneUpstreams -InstallToSunbird
```

> **Note:** `types/phoenix.d.ts` is synced from `sunbird-tools/sunbird` (`crates/runtime/phoenix.d.ts`). Running `-CloneUpstreams` refreshes it against the latest upstream Sunbird commit before running `npm run typecheck` and `npm run build`.
