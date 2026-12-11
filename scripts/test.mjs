import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");

function parseBanner(source) {
    const meta = {};
    for (const rawLine of source.split("\n")) {
        const line = rawLine.trim();
        if (!line) continue;
        if (!line.startsWith("//")) break;
        const m = /^\/\/\s*@([\w-]+)\s*(.*)$/.exec(line);
        if (m) meta[m[1]] = m[2].trim();
    }
    return meta;
}

function createHarness(pluginName, permissions, opts = {}) {
    const storageMap = new Map(Object.entries(opts.storage ?? {}));
    const settingOverrides = opts.settings ?? {};
    const settingAccessors = {};
    const commands = new Map();
    const sendInterceptors = [];
    const requestHooks = [];
    const responseHooks = [];
    const gatewayOn = new Map();
    const gatewayHooks = new Map();
    const gatewaySendHooks = new Map();
    const messageActions = [];
    const menuActions = [];
    const messageAccessories = [];
    const composerButtons = [];
    const serverButtons = [];
    const accountButtons = [];
    const headerButtons = [];
    const openPages = [];
    const unloads = [];
    const toasts = [];
    const notifications = [];
    const copied = [];
    const discordCalls = [];
    const fetchCalls = [];
    const localMessages = [];
    const logs = [];

    const hasPerm = (p) => permissions.includes(p) || (p !== "native" && permissions.includes("hooks"));

    const gateway = {};
    const gatewayNames = [
        "ready",
        "readySupplemental",
        "userUpdate",
        "messageCreate",
        "messageUpdate",
        "messageDelete",
        "messageDeleteBulk",
        "guildCreate",
        "guildEmojisUpdate",
        "voiceStateUpdate",
    ];
    for (const name of gatewayNames) {
        if (hasPerm("gateway")) {
            gateway[name] = { name };
        }
    }
    gateway.onSend = (op, handler) => {
        if (!hasPerm("hooks")) throw new Error("gateway.onSend requires hooks permission");
        gatewaySendHooks.set(op, handler);
        return () => gatewaySendHooks.delete(op);
    };

    const phoenix = {
        platform: "windows",
        gateway,
        on(sig, listener) {
            if (!sig?.name) throw new Error("phoenix.on called with missing gateway handle");
            const list = gatewayOn.get(sig.name) ?? [];
            list.push(listener);
            gatewayOn.set(sig.name, list);
        },
        hook(sig, hooks) {
            if (!sig?.name) throw new Error("phoenix.hook called with missing gateway handle");
            const list = gatewayHooks.get(sig.name) ?? [];
            list.push(hooks);
            gatewayHooks.set(sig.name, list);
        },
        dispatch: () => true,
        enqueue: () => {},
        log: {
            debug: (...a) => logs.push(["debug", ...a]),
            info: (...a) => logs.push(["info", ...a]),
            warn: (...a) => logs.push(["warn", ...a]),
            error: (...a) => logs.push(["error", ...a]),
        },
        storage: {
            get: (k) => storageMap.get(k),
            set: (k, v) => storageMap.set(k, v),
            delete: (k) => storageMap.delete(k),
            keys: () => Array.from(storageMap.keys()),
        },
        settings: {
            define(schema) {
                const out = {};
                for (const [k, spec] of Object.entries(schema)) {
                    assert.ok(spec.title, `Setting ${k} missing title`);
                    const current = k in settingOverrides ? settingOverrides[k] : spec.default;
                    settingAccessors[k] = current;
                    Object.defineProperty(out, k, {
                        enumerable: true,
                        get: () => settingAccessors[k],
                        set: (val) => {
                            settingAccessors[k] = val;
                        },
                    });
                }
                return out;
            },
        },
        commands: {
            register(def) {
                assert.match(def.name, /^[a-z0-9-]+$/, `Invalid command name "${def.name}"`);
                assert.ok(def.name.length <= 32, `Command name too long: ${def.name}`);
                let sawOptional = false;
                for (const opt of def.options ?? []) {
                    assert.match(opt.name, /^[a-z0-9_-]{1,32}$/, `Invalid option name "${opt.name}"`);
                    assert.ok(opt.description?.trim(), `Option ${opt.name} missing description`);
                    if (opt.required) {
                        assert.ok(!sawOptional, `Required option ${opt.name} came after optional`);
                    } else {
                        sawOptional = true;
                    }
                }
                commands.set(def.name, def);
                return () => commands.delete(def.name);
            },
            list: () => Array.from(commands.values()),
        },
        stores: hasPerm("gateway")
            ? {
                  async sql(query, ...args) {
                      if (opts.onSql) return opts.onSql(query, ...args);
                      return [];
                  },
              }
            : undefined,
        messages: hasPerm("messages")
            ? {
                  addLocal(channelId, content) {
                      localMessages.push({ channelId, content });
                      return "local-1";
                  },
                  updateLocal: () => true,
                  deleteLocal: () => true,
                  onSend(interceptor) {
                      sendInterceptors.push(interceptor);
                      return () => {
                          const i = sendInterceptors.indexOf(interceptor);
                          if (i >= 0) sendInterceptors.splice(i, 1);
                      };
                  },
                  onEmojiPick: () => () => {},
                  onStickerPick: () => () => {},
              }
            : undefined,
        discord: {
            onRequest(filter, handler) {
                if (!hasPerm("discord")) throw new Error("discord.onRequest requires discord permission");
                requestHooks.push({ filter, handler });
                return () => {};
            },
            onResponse(filter, handler) {
                if (!hasPerm("discord")) throw new Error("discord.onResponse requires discord permission");
                const entry = { filter, handler };
                responseHooks.push(entry);
                return () => {
                    const idx = responseHooks.indexOf(entry);
                    if (idx >= 0) responseHooks.splice(idx, 1);
                };
            },
            async me() {
                if (!hasPerm("discord")) throw new Error("discord.me requires discord permission");
                return opts.me ?? { id: "100", username: "tester", global_name: "Tester" };
            },
            async request(p, init) {
                if (!hasPerm("discord")) throw new Error("discord.request requires discord permission");
                discordCalls.push({ method: init?.method ?? "GET", path: p, body: init?.body });
                if (opts.onDiscord) return opts.onDiscord(init?.method ?? "GET", p, init?.body);
                return { status: 200, ok: true, text: () => "{}", json: () => ({}) };
            },
            get: (p) => phoenix.discord.request(p, { method: "GET" }),
            delete: (p) => phoenix.discord.request(p, { method: "DELETE" }),
            post: (p, body) => phoenix.discord.request(p, { method: "POST", body }),
            put: (p, body) => phoenix.discord.request(p, { method: "PUT", body }),
            patch: (p, body) => phoenix.discord.request(p, { method: "PATCH", body }),
        },
        ui: {
            addComposerButton(options) {
                assert.ok(typeof options.icon === "string" && options.icon.length > 0, "icon required");
                assert.ok(typeof options.label === "string" && options.label.length > 0, "label required");
                const entry = { ...options };
                composerButtons.push(entry);
                const fn = () => {
                    const idx = composerButtons.indexOf(entry);
                    if (idx >= 0) composerButtons.splice(idx, 1);
                };
                fn.update = (patch) => Object.assign(entry, patch);
                return fn;
            },
            addServerListButton(options) {
                assert.ok(typeof options.label === "string" && options.label.length > 0, "server button label required");
                const entry = { ...options };
                serverButtons.push(entry);
                const fn = () => {
                    const idx = serverButtons.indexOf(entry);
                    if (idx >= 0) serverButtons.splice(idx, 1);
                };
                fn.update = (patch) => Object.assign(entry, patch);
                return fn;
            },
            addAccountButton(options) {
                assert.ok(typeof options.label === "string" && options.label.length > 0, "account button label required");
                const entry = { ...options };
                accountButtons.push(entry);
                const fn = () => {
                    const idx = accountButtons.indexOf(entry);
                    if (idx >= 0) accountButtons.splice(idx, 1);
                };
                fn.update = (patch) => Object.assign(entry, patch);
                return fn;
            },
            addHeaderButton(options) {
                assert.ok(typeof options.label === "string" && options.label.length > 0, "header button label required");
                const entry = { ...options };
                headerButtons.push(entry);
                const fn = () => {
                    const idx = headerButtons.indexOf(entry);
                    if (idx >= 0) headerButtons.splice(idx, 1);
                };
                fn.update = (patch) => Object.assign(entry, patch);
                return fn;
            },
            openPage(options) {
                const page = { ...options, closed: false };
                openPages.push(page);
                return {
                    close() {
                        page.closed = true;
                    },
                };
            },
            addMessageAction(options) {
                messageActions.push(options);
                return () => {};
            },
            addMenuAction(options) {
                menuActions.push(options);
                return () => {};
            },
            addMessageAccessory(options) {
                messageAccessories.push(options);
                return () => {};
            },
            copy(text) {
                copied.push(text);
            },
            toast(text) {
                toasts.push(text);
            },
            notify(options) {
                notifications.push(options);
                return () => {};
            },
            async showSheet(options) {
                opts.sheets?.push(options);
                return opts.sheetChoice ?? 0;
            },
        },
        onUnload(fn) {
            unloads.push(fn);
        },
        async fetch(url, init) {
            if (!hasPerm("http")) throw new Error(`fetch to ${url} requires http permission`);
            fetchCalls.push({ url, init });
            if (opts.onFetch) return opts.onFetch(url, init);
            return { status: 200, ok: true, text: () => "{}", json: () => ({}) };
        },
        sleep: async (ms) => {
            opts.sleeps?.push(ms);
        },
    };

    let virtualClockOffset = 0;
    const TestDate = class extends Date {
        static now() {
            return Date.now() + virtualClockOffset;
        }
    };

    // QuickJS-like minimal globals: deliberately omit window, document, setTimeout, URL, atob, TextDecoder.
    const sandbox = vm.createContext({
        phoenix: {
            ...phoenix,
            sleep: async (ms) => {
                opts.sleeps?.push(ms);
                if (opts.advanceClockOnSleep) virtualClockOffset += ms;
            },
        },
        console,
        Math,
        Date: TestDate,
        JSON,
        RegExp,
        Array,
        Object,
        String,
        Number,
        Boolean,
        Map,
        Set,
        Promise,
        Error,
        TypeError,
        RangeError,
        Proxy,
        Reflect,
        Symbol,
        encodeURIComponent,
        decodeURIComponent,
        parseInt,
        parseFloat,
        isNaN,
        Number_isFinite: Number.isFinite,
    });

    const source = fs.readFileSync(path.join(distDir, `${pluginName}.js`), "utf8");
    vm.runInContext(source, sandbox, { filename: `${pluginName}.js` });

    return {
        phoenix,
        commands,
        sendInterceptors,
        requestHooks,
        responseHooks,
        gatewayOn,
        gatewayHooks,
        messageActions,
        menuActions,
        messageAccessories,
        composerButtons,
        serverButtons,
        accountButtons,
        headerButtons,
        openPages,
        unloads,
        toasts,
        notifications,
        copied,
        discordCalls,
        fetchCalls,
        localMessages,
        logs,
        settingAccessors,
        runSend(text, channelId = "chan1") {
            let current = text;
            for (const fn of sendInterceptors) {
                const res = fn(current, { channelId, currentUserId: "100", reply: () => "id" });
                if (res === false) return false;
                if (typeof res === "string") current = res;
            }
            return current;
        },
        async runCommand(name, args = "", options, channelId = "chan1") {
            const cmd = commands.get(name);
            assert.ok(cmd, `Command /${name} not registered in ${pluginName}`);
            const replies = [];
            const res = await cmd.execute(args, {
                channelId,
                currentUserId: "100",
                options,
                reply: (t) => {
                    replies.push(t);
                    return "local";
                },
            });
            return { result: res, replies };
        },
        async triggerResponse(method, reqPath, status, body) {
            let currentBody = typeof body === "string" ? body : JSON.stringify(body);
            let currentStatus = status;
            for (const hook of responseHooks) {
                if (hook.filter?.method && hook.filter.method !== method) continue;
                if (hook.filter?.pathPrefix && !reqPath.startsWith(hook.filter.pathPrefix)) continue;
                const out = await hook.handler({ method, path: reqPath, status: currentStatus, body: currentBody });
                if (out && typeof out.body === "string") currentBody = out.body;
                if (out && typeof out.status === "number") currentStatus = out.status;
            }
            return { status: currentStatus, body: currentBody };
        },
        unload() {
            for (const fn of unloads) fn();
        },
    };
}

test("all 31 built plugin bundles have valid banners, load under QuickJS-like globals, and unload cleanly", () => {
    const files = fs.readdirSync(distDir).filter((f) => f.endsWith(".js")).sort();
    assert.equal(files.length, 31);

    for (const file of files) {
        const name = file.replace(/\.js$/, "");
        const src = fs.readFileSync(path.join(distDir, file), "utf8");
        const banner = parseBanner(src);
        assert.ok(banner.description, `${file} missing // @description`);
        assert.ok(banner.version, `${file} missing // @version`);
        assert.ok(banner.author, `${file} missing // @author`);

        const permissions = banner.permissions ? banner.permissions.split(/\s+/).filter(Boolean) : [];
        const h = createHarness(name, permissions);
        assert.equal(
            h.logs.filter((l) => l[0] === "error").length,
            0,
            `${file} logged errors on load: ${JSON.stringify(h.logs)}`
        );
        h.unload();
    }

    const external = JSON.parse(fs.readFileSync(path.join(distDir, "external.json"), "utf8"));
    assert.equal(external.length, 31);
    for (const entry of external) {
        assert.match(entry.name, /^[A-Za-z0-9_-]{1,64}$/);
        assert.ok(entry.description.length > 0);
        assert.equal(entry.format, "js");
        assert.match(entry.url, /^https:\/\/.+\.js$/);
        assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
});

test("clearURLs strips tracking query params while preserving legitimate params", () => {
    const h = createHarness("clearURLs", ["messages"]);
    const out = h.runSend(
        "watch https://youtube.com/watch?v=dQw4w9WgXcQ&si=abc&utm_source=share and https://example.com/?fbclid=123#top"
    );
    assert.equal(
        out,
        "watch https://youtube.com/watch?v=dQw4w9WgXcQ and https://example.com/#top"
    );
});

test("textReplace applies configured replacement rules", () => {
    const h = createHarness("textReplace", ["messages"], {
        settings: {
            rulesJson: JSON.stringify([
                { find: "teh", replace: "the" },
                { find: "\\bbrb\\b", replace: "be right back", regex: true },
            ]),
        },
    });
    assert.equal(h.runSend("teh quick brb"), "the quick be right back");
});

test("greentext formats > lines as green ANSI codeblocks and ignores >> or > quotes", () => {
    const h = createHarness("greentext", ["messages"]);
    assert.equal(h.runSend(">be me\n>porting plugins"), "```ansi\n\u001b[0;32m>be me\n>porting plugins\n```");
    assert.equal(h.runSend("> normal quote"), "> normal quote");
    assert.equal(h.runSend(">>double"), ">>double");
});

test("polishWording fixes contractions and preserves inline codeblocks", () => {
    const h = createHarness("polishWording", ["messages"], {
        settings: { fixCapitalization: true },
    });
    assert.equal(h.runSend("i cant fix `dont touch` today"), "I can't fix `dont touch` today");
});

test("writeUpperCase capitalizes sentence beginnings and respects blockedWords", () => {
    const h = createHarness("writeUpperCase", ["messages"]);
    assert.equal(
        h.runSend("hello world. https://example.com ok fine! yes"),
        "Hello world. https://example.com ok fine! Yes"
    );
});

test("talkInReverse and ingtoninator toggle via composer buttons", () => {
    const rev = createHarness("talkInReverse", ["messages"]);
    assert.equal(rev.runSend("hello"), "hello");
    rev.composerButtons[0].onPress({ channelId: "c1", currentUserId: "100", reply: () => "" });
    assert.equal(rev.runSend("hello"), "olleh");

    const ing = createHarness("ingtoninator", ["messages"]);
    const out = ing.runSend("hello world");
    assert.notEqual(out, "hello world");
    assert.ok(out.toLowerCase().includes("ington"));
});

test("signature appends footer and toggles via /signature", async () => {
    const h = createHarness("signature", ["messages"]);
    assert.equal(h.runSend("hi"), "hi\n> a chronic discord user");
    await h.runCommand("signature", "false", { value: false });
    assert.equal(h.runSend("hi"), "hi");
});

test("unindent strips shared indentation on send and edit requests", () => {
    const h = createHarness("unindent", ["messages", "discord"]);
    const sent = h.runSend("```ts\n    const a = 1;\n        const b = 2;\n```");
    assert.equal(sent, "```ts\nconst a = 1;\n    const b = 2;\n```");

    const editRes = h.requestHooks[0].handler({
        method: "PATCH",
        path: "/channels/123/messages/456",
        body: JSON.stringify({ content: "```js\n\tlet x = 1;\n\tlet y = 2;\n```" }),
        json() {
            return JSON.parse(this.body);
        },
    });
    assert.equal(editRes.body.content, "```js\nlet x = 1;\nlet y = 2;\n```");
});

test("normalizeMessageLinks strips canary/ptb on send and copies canonical message link", async () => {
    const h = createHarness("normalizeMessageLinks", ["messages", "discord", "gateway"], {
        onSql: () => [{ v: JSON.stringify({ id: "c1", guild_id: "g9" }) }],
    });
    assert.equal(
        h.runSend("https://canary.discord.com/channels/1/2/3 https://ptb.discord.com/channels/4/5/6"),
        "https://discord.com/channels/1/2/3 https://discord.com/channels/4/5/6"
    );
    await h.messageActions[0].onPress({ channelId: "c1", messageId: "m2", currentUserId: "100", reply: () => "" });
    assert.equal(h.copied[0], "https://discord.com/channels/g9/c1/m2");
});

test("googleThat formats search links cleanly", async () => {
    const h = createHarness("googleThat", []);
    const { result } = await h.runCommand("googlethat", "discord phoenix", { input: "discord phoenix" });
    assert.equal(result, "https://www.google.com/search?q=discord%20phoenix");
});

test("moreCommands executes text, math, morse, uwuify, and kaomoji commands", async () => {
    const h = createHarness("moreCommands", ["messages", "discord", "http"]);
    assert.equal((await h.runCommand("mock", "hello", { message: "hello" })).result, "hElLo");
    assert.equal((await h.runCommand("morse", "SOS", { text: "SOS" })).result, "... --- ...");
    assert.equal((await h.runCommand("morse", "... --- ...", { text: "... --- ..." })).result, "Sos");
    assert.equal((await h.runCommand("shrug", "hi", { message: "hi" })).result, "hi ¯\\_(ツ)_/¯");
    assert.equal((await h.runCommand("flipcoin")).result.startsWith("The coin landed on: "), true);
    const wc = await h.runCommand("wordcount", "one two three", { message: "one two three" });
    assert.equal(wc.localMessages ?? wc.replies[0] ?? h.localMessages[0]?.content, "The message contains 3 words.");
});

test("baseDecoder decodes UTF-8 Base64 in QuickJS without atob or TextDecoder", async () => {
    const sheets = [];
    const h = createHarness("baseDecoder", [], { sheets, sheetChoice: 0 });
    const encoded = Buffer.from("Hello 🌞", "utf8").toString("base64");
    const ctx = {
        channelId: "c1",
        messageId: "m1",
        currentUserId: "100",
        reply: () => "",
        message: { id: "m1", channel_id: "c1", content: `secret: ${encoded}` },
    };
    assert.equal(h.messageActions[0].visible(ctx), true);
    await h.messageActions[0].onPress(ctx);
    assert.equal(sheets[0].text, "Hello 🌞");
    assert.equal(h.copied[0], "Hello 🌞");
});

test("unitConverter and toneIndicators render message accessories", async () => {
    const uc = createHarness("unitConverter", []);
    const renderedUc = uc.messageAccessories[0].render({
        message: { content: "Driving at 100km/h in 25°C" },
    });
    assert.ok(renderedUc.text.includes("62.15mph") && renderedUc.text.includes("77.00°F"));

    const ti = createHarness("toneIndicators", []);
    const renderedTi = ti.messageAccessories[0].render({
        message: { content: "just kidding /j /srs" },
    });
    assert.equal(renderedTi.text, "/j: Joking · /srs: Serious");
});

test("replyPingControl and stickerBlocker mutate incoming messageCreate payloads", () => {
    const rpc = createHarness("replyPingControl", ["gateway", "discord"], {
        settings: { replyPingBlacklist: "200" },
    });
    rpc.gatewayOn.get("ready")[0]({ user: { id: "100", username: "me" } });
    const blockedMsg = {
        id: "m2",
        channel_id: "c1",
        author: { id: "200", username: "spammer" },
        mentions: [{ id: "100", username: "me" }],
        referenced_message: { id: "m1", author: { id: "100" } },
    };
    const mutated = rpc.gatewayHooks.get("messageCreate")[0].before(blockedMsg);
    assert.equal(mutated.mentions.length, 0);

    const sb = createHarness("stickerBlocker", ["gateway"], {
        settings: { blockedStickers: "999" },
    });
    const stickerMsg = {
        id: "m3",
        channel_id: "c1",
        content: "",
        sticker_items: [{ id: "999", name: "Wave" }],
    };
    const stripped = sb.gatewayHooks.get("messageCreate")[0].before(stickerMsg);
    assert.equal(stripped.sticker_items.length, 0);
    assert.equal(stripped.content, "[Blocked Sticker: Wave]");
});

test("sedEnhanced patches previous own message and cancels sed send", async () => {
    const h = createHarness("sedEnhanced", ["messages", "discord", "gateway"]);
    h.gatewayOn.get("ready")[0]({ user: { id: "100", username: "me" } });
    h.gatewayOn.get("messageCreate")[0]({
        id: "msg-1",
        channel_id: "c1",
        content: "hello wrld wrld",
        author: { id: "100" },
        attachments: [],
    });
    const res = h.runSend("s/wrld/world/g", "c1");
    assert.equal(res, false);
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(h.discordCalls[0].method, "PATCH");
    assert.equal(h.discordCalls[0].path, "/channels/c1/messages/msg-1");
    assert.equal(h.discordCalls[0].body.content, "hello world world");
});

test("splitLargeMessages chunks oversized sends and posts sequentially", async () => {
    const sleeps = [];
    const h = createHarness("splitLargeMessages", ["messages", "discord", "gateway"], {
        sleeps,
        settings: { sendDelay: 0.5, splitMode: "spaces" },
        onSql: () => [{ v: JSON.stringify({ id: "c1", rate_limit_per_user: 0 }) }],
    });
    const longMsg = Array.from({ length: 500 }, () => "word").join(" ");
    assert.equal(h.runSend(longMsg, "c1"), false);
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(h.discordCalls.length, 2);
    assert.ok(h.discordCalls.every((c) => c.method === "POST" && c.body.content.length <= 2000));
});

test("copyUserMention, copyUserURLs, copyProfileColors, repeatMessages, friendInvites, and voiceChatUtils invoke expected APIs", async () => {
    const cm = createHarness("copyUserMention", []);
    cm.menuActions[0].onPress({ target: "user", id: "555", userId: "555" });
    assert.equal(cm.copied[0], "<@555>");

    const cu = createHarness("copyUserURLs", []);
    cu.menuActions[0].onPress({ target: "user", id: "555", userId: "555" });
    assert.equal(cu.copied[0], "<https://discord.com/users/555>");

    const cp = createHarness("copyProfileColors", ["discord"], {
        onDiscord: () => ({
            status: 200,
            ok: true,
            json: () => ({ user_profile: { theme_colors: [0x112233, 0xaabbcc] } }),
        }),
    });
    cp.menuActions[0].onPress({ target: "user", id: "555", userId: "555" });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(cp.copied[0], "Primary-color #112233, Secondary-Color #aabbcc");

    const rm = createHarness("repeatMessages", ["discord"]);
    rm.messageActions[0].children[0].onPress({
        channelId: "c1",
        messageId: "m1",
        message: { id: "m1", channel_id: "c1", content: "echo me", attachments: [] },
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(rm.discordCalls[0].method, "POST");
    assert.equal(rm.discordCalls[0].body.content, "echo me");

    const fi = createHarness("friendInvites", ["discord", "messages"], {
        onDiscord: () => ({
            status: 200,
            ok: true,
            json: () => ({ code: "abc123", expires_at: "2030-01-01T00:00:00Z", max_uses: 5 }),
        }),
    });
    await fi.runCommand("create-friend-invite", "", undefined, "c1");
    assert.equal(fi.discordCalls[0].path, "/users/@me/invites");
    assert.ok(fi.localMessages[0].content.includes("discord.gg/abc123"));

    const vc = createHarness("voiceChatUtils", ["gateway", "discord"]);
    vc.gatewayOn.get("ready")[0]({ user: { id: "100" } });
    vc.gatewayOn.get("voiceStateUpdate")[0]({ user_id: "200", channel_id: "vc1" });
    vc.menuActions[0].children[0].onPress({ target: "channel", id: "vc1", channelId: "vc1" });
    assert.equal(vc.copied[0], "<@200>");
});

test("messageNotifier, pingNotifications, bypassStatus, atSomeone, and scheduledMessages behave as expected", async () => {
    const mn = createHarness("messageNotifier", ["gateway"], {
        settings: { users: "777" },
        onSql: () => [{ v: JSON.stringify({ id: "c1", name: "general" }) }],
    });
    mn.gatewayOn.get("messageCreate")[0]({
        id: "m1",
        channel_id: "c1",
        content: "hello!",
        author: { id: "777", username: "friend", global_name: "Bestie" },
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(mn.notifications[0].title, "Bestie sent a message");

    const pn = createHarness("pingNotifications", ["gateway", "discord"], {
        onSql: () => [{ v: JSON.stringify({ id: "c1", name: "general" }) }],
    });
    pn.gatewayOn.get("ready")[0]({ user: { id: "100", username: "me" } });
    pn.gatewayOn.get("messageCreate")[0]({
        id: "m2",
        channel_id: "c1",
        guild_id: "g1",
        channel_type: 0,
        content: "hey <@100>",
        author: { id: "200", username: "alice", global_name: "Alice" },
        mentions: [{ id: "100", username: "me" }],
        mention_everyone: false,
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(pn.notifications[0].title, "Alice (#general)");
    assert.equal(pn.notifications[0].body, "hey @me");

    const bs = createHarness("bypassStatus", ["gateway", "discord", "hooks"], {
        settings: { users: "333", statusToUse: "dnd" },
        onSql: () => [{ v: JSON.stringify({ id: "dm1", type: 1 }) }],
    });
    bs.gatewayOn.get("ready")[0]({ user: { id: "100", username: "me" } });
    bs.gatewayOn.get("messageCreate")[0]({
        id: "m3",
        channel_id: "dm1",
        channel_type: 1,
        flags: 0,
        content: "urgent ping",
        author: { id: "333", username: "boss", global_name: "Boss" },
        mentions: [],
        mention_everyone: false,
    });
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(bs.notifications[0].title, "Boss (DM)");

    const as = createHarness("atSomeone", ["messages", "gateway", "discord"]);
    as.gatewayOn.get("messageCreate")[0]({
        id: "m4",
        channel_id: "c1",
        guild_id: "g1",
        author: { id: "888", username: "bob" },
    });
    assert.equal(as.runSend("hi @someone", "c1"), "hi <@888>");

    const sleeps = [];
    const sm = createHarness("scheduledMessages", ["messages", "discord"], {
        sleeps,
        advanceClockOnSleep: true,
    });
    await sm.runCommand("schedule", "", { minutes: 1, message: "ping later" }, "c1");
    await new Promise((r) => setTimeout(r, 10));
    assert.ok(sleeps.includes(60_000));
    assert.ok(sm.localMessages[0].content.includes("Scheduled message"));
    assert.equal(sm.discordCalls[0].method, "POST");
    assert.deepEqual(sm.discordCalls[0].body.content, "ping later");
    sm.unload();
});

test("equicordQuestify mounts buttons, filters responses, opens GPUI dashboard, and auto-completes quests", async () => {
    const questsPayload = {
        quests: [
            {
                id: "q-video",
                config: {
                    starts_at: "2026-01-01T00:00:00Z",
                    expires_at: "2030-01-01T00:00:00Z",
                    messages: { quest_name: "Watch Trailer", game_title: "SkyGame", game_publisher: "SkyCo" },
                    task_config_v2: { tasks: { WATCH_VIDEO: { type: "WATCH_VIDEO", target: 15 } } },
                    rewards_config: { rewards: [{ orb_quantity: 500, messages: { name: "500 Orbs" } }] },
                },
                user_status: { enrolled_at: null, completed_at: null, claimed_at: null, progress: {} },
            },
            {
                id: "q-claimed",
                config: {
                    starts_at: "2026-01-01T00:00:00Z",
                    expires_at: "2030-01-01T00:00:00Z",
                    messages: { quest_name: "Already Claimed", game_title: "DoneGame", game_publisher: "DoneCo" },
                    task_config_v2: { tasks: { PLAY_ON_DESKTOP: { type: "PLAY_ON_DESKTOP", target: 60 } } },
                    rewards_config: { rewards: [{ messages: { name: "Avatar Frame" } }] },
                },
                user_status: { enrolled_at: "2026-01-02T00:00:00Z", completed_at: "2026-01-02T00:05:00Z", claimed_at: "2026-01-02T00:06:00Z", progress: {} },
            },
            {
                id: "q-play",
                config: {
                    starts_at: "2026-01-02T00:00:00Z",
                    expires_at: "2030-01-02T00:00:00Z",
                    messages: { quest_name: "Stream Quest", game_title: "StreamGame", game_publisher: "StreamCo" },
                    task_config_v2: {
                        tasks: {
                            STREAM_ON_DESKTOP: {
                                type: "STREAM_ON_DESKTOP",
                                target: 30,
                                applications: [{ id: "app-99" }],
                            },
                        },
                    },
                    rewards_config: { rewards: [{ messages: { name: "Badge" } }] },
                },
                user_status: { enrolled_at: "2026-01-02T00:00:00Z", completed_at: null, claimed_at: null, progress: {} },
            },
        ],
    };

    const sleeps = [];
    let videoDone = false;
    let playBeats = 0;

    const eq = createHarness("equicordQuestify", ["discord", "gateway"], {
        sleeps,
        advanceClockOnSleep: true,
        settings: { hideClaimedInDiscord: true, completeVideoQuestsQuicker: true, fetchIntervalMinutes: 0 },
        onDiscord(method, reqPath, body) {
            if (method === "GET" && reqPath === "/quests/@me") {
                return { status: 200, ok: true, json: () => questsPayload };
            }
            if (method === "POST" && reqPath === "/quests/q-video/enroll") {
                return { status: 200, ok: true, json: () => ({ enrolled_at: "2026-01-03T00:00:00Z" }) };
            }
            if (method === "POST" && reqPath === "/quests/q-video/video-progress") {
                const done = body.timestamp >= 15;
                if (done) videoDone = true;
                return {
                    status: 200,
                    ok: true,
                    json: () => ({
                        completed_at: done ? "2026-01-03T00:01:00Z" : null,
                        progress: { WATCH_VIDEO: { value: body.timestamp } },
                    }),
                };
            }
            if (method === "POST" && reqPath === "/quests/q-play/heartbeat") {
                playBeats++;
                const done = playBeats >= 2 || body.terminal === true;
                return {
                    status: 200,
                    ok: true,
                    json: () => ({
                        completed_at: done ? "2026-01-03T00:02:00Z" : null,
                        progress: { STREAM_ON_DESKTOP: { value: done ? 30 : 20 } },
                    }),
                };
            }
            return { status: 200, ok: true, json: () => ({}) };
        },
    });

    assert.equal(eq.serverButtons.length, 1);
    assert.equal(eq.accountButtons.length, 1);
    assert.equal(eq.headerButtons.length, 1);

    eq.gatewayOn.get("ready")[0]({ user: { id: "100" } });

    const filteredRes = await eq.triggerResponse("GET", "/quests/@me", 200, questsPayload);
    const filteredJson = JSON.parse(filteredRes.body);
    assert.equal(filteredJson.quests.length, 2);
    assert.ok(filteredJson.quests.every((q) => q.id !== "q-claimed"));
    assert.equal(eq.serverButtons[0].label, "Q:2");

    await eq.runCommand("quests", "", undefined, "c1");
    assert.ok(eq.openPages.length >= 1);
    const lastPage = eq.openPages[eq.openPages.length - 1];
    assert.equal(lastPage.title, "Equicord Questify");
    const questTextSection = lastPage.sections.find((s) => s.title && s.title.startsWith("Quests (Page"));
    assert.ok(questTextSection.text.includes("Watch Trailer"));

    // Simulate the user closing the modal via X/Esc/native Close (activePageHandle stays set in plugin)
    const pagesAfterDashboard = eq.openPages.length;

    // Background /quests/@me response must NOT pop the modal back open
    await eq.triggerResponse("GET", "/quests/@me", 200, questsPayload);
    assert.equal(eq.openPages.length, pagesAfterDashboard);

    // Auto-completing via command (progress ticks + completion) must NOT pop the modal back open
    await eq.runCommand("quest-complete", "q-video", { quest_id: "q-video" }, "c1");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(videoDone, true);
    assert.equal(eq.openPages.length, pagesAfterDashboard);
    assert.ok(eq.discordCalls.some((c) => c.path === "/quests/q-video/enroll" && c.body.location === 11));
    assert.ok(eq.discordCalls.some((c) => c.path === "/quests/q-video/video-progress"));

    await eq.runCommand("quest-complete", "q-play", { quest_id: "q-play" }, "c1");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(eq.openPages.length, pagesAfterDashboard);
    const hbCall = eq.discordCalls.find((c) => c.path === "/quests/q-play/heartbeat");
    assert.ok(hbCall);
    assert.equal(hbCall.body.stream_key, "call:0:100");
    assert.ok(eq.notifications.some((n) => n.title === "Quest Completed!"));

    // /quest-ignore and /quest-stop must NOT pop the modal back open
    await eq.runCommand("quest-ignore", "q-play", { quest_id: "q-play" }, "c1");
    await eq.runCommand("quest-stop", "", undefined, "c1");
    assert.equal(eq.openPages.length, pagesAfterDashboard);

    // Inspecting a completed unclaimed quest must NOT offer a Claim Reward button (captcha-gated)
    const inspectSection = lastPage.sections.find((s) => s.title === "Inspect / Manage Quest");
    const videoBtn = inspectSection.buttons.find((b) => b.label === "Watch Trailer");
    assert.ok(videoBtn);
    videoBtn.onPress();
    const detailPage = eq.openPages[eq.openPages.length - 1];
    assert.equal(detailPage.title, "Watch Trailer");
    const detailActions = detailPage.sections.find((s) => s.title === "Actions");
    assert.ok(detailActions.buttons.every((b) => !/claim/i.test(b.label)));
    const detailCode = detailPage.sections.find((s) => s.title === "Quest Details");
    assert.ok(detailCode.text.includes("Discord's Quests tab"));
    assert.ok(eq.discordCalls.every((c) => !c.path.includes("/claim-reward")));

    eq.unload();
});

