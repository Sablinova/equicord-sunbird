import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const pluginsDir = path.join(rootDir, "src", "plugins");
const distDir = path.join(rootDir, "dist");
const docsDir = path.join(rootDir, "docs");

const REPO_SLUG = process.env.GITHUB_REPOSITORY || "Sablinova/equicord-sunbird";
const RELEASE_TAG = process.env.RELEASE_TAG || "";

const OVERLAP_BUILTINS = new Set(["clearURLs", "textReplace"]);

const CATEGORY_MAP = {
    atSomeone: "Messages",
    baseDecoder: "UI & Context",
    bypassStatus: "Notifications",
    clearURLs: "Messages",
    copyProfileColors: "UI & Context",
    copyUserMention: "UI & Context",
    copyUserURLs: "UI & Context",
    equicordQuestify: "UI & Context",
    friendInvites: "Commands",
    googleThat: "Commands",
    greentext: "Messages",
    ingtoninator: "Messages",
    messageNotifier: "Notifications",
    moreCommands: "Commands",
    normalizeMessageLinks: "Messages",
    pingNotifications: "Notifications",
    polishWording: "Messages",
    repeatMessages: "UI & Context",
    replyPingControl: "Notifications",
    scheduledMessages: "Commands",
    sedEnhanced: "Messages",
    signature: "Messages",
    splitLargeMessages: "Messages",
    stickerBlocker: "UI & Context",
    talkInReverse: "Messages",
    textReplace: "Messages",
    toneIndicators: "UI & Context",
    unindent: "Messages",
    unitConverter: "UI & Context",
    voiceChatUtils: "UI & Context",
    writeUpperCase: "Messages",
};

function formatManifestBanner(manifest) {
    const lines = [];
    if (manifest.description) lines.push(`// @description ${manifest.description}`);
    if (manifest.version) lines.push(`// @version ${manifest.version}`);
    if (manifest.author) lines.push(`// @author ${manifest.author}`);
    if (manifest.platform) {
        const platforms = Array.isArray(manifest.platform) ? manifest.platform : [manifest.platform];
        lines.push(`// @platform ${platforms.join(",")}`);
    }
    if (manifest.enabled === false) lines.push("// @enabled false");
    if (manifest.warning) lines.push(`// @warning ${manifest.warning}`);
    if (manifest.unlisted) lines.push("// @unlisted");
    if (manifest.minSunbird) lines.push(`// @min-sunbird ${manifest.minSunbird}`);
    if (Array.isArray(manifest.permissions) && manifest.permissions.length > 0) {
        lines.push(`// @permissions ${manifest.permissions.join(" ")}`);
    }
    return lines.join("\n");
}

async function readManifest(manifestPath) {
    const result = await build({
        entryPoints: [manifestPath],
        bundle: false,
        write: false,
        format: "cjs",
        platform: "neutral",
        target: "es2020",
    });
    const code = result.outputFiles[0].text;
    const mod = { exports: {} };
    const fn = new Function("module", "exports", code);
    fn(mod, mod.exports);
    return mod.exports.default ?? mod.exports;
}

function sha256Hex(filePath) {
    return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

async function main() {
    fs.mkdirSync(distDir, { recursive: true });
    fs.mkdirSync(docsDir, { recursive: true });

    const entries = fs
        .readdirSync(pluginsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();

    const externalEntries = [];
    const catalogEntries = [];

    const downloadBase = RELEASE_TAG
        ? `https://github.com/${REPO_SLUG}/releases/download/${RELEASE_TAG}/`
        : `https://github.com/${REPO_SLUG}/releases/latest/download/`;

    const builtItems = await Promise.all(
        entries.map(async (name) => {
            const pluginDir = path.join(pluginsDir, name);
            const entryPoint = path.join(pluginDir, "src", "index.ts");
            const manifestPath = path.join(pluginDir, "manifest.ts");

            if (!fs.existsSync(entryPoint) || !fs.existsSync(manifestPath)) {
                console.warn(`Skipping ${name}: missing src/index.ts or manifest.ts`);
                return null;
            }

            const manifest = await readManifest(manifestPath);
            const banner = formatManifestBanner(manifest);
            const outfile = path.join(distDir, `${name}.js`);

            await build({
                entryPoints: [entryPoint],
                outfile,
                bundle: true,
                format: "iife",
                target: "es2023",
                platform: "neutral",
                mainFields: ["module", "main"],
                banner: banner ? { js: banner } : undefined,
                alias: {
                    "@utils": path.join(rootDir, "src", "shim", "utils"),
                    "@api": path.join(rootDir, "src", "shim", "api"),
                    "@webpack/common": path.join(rootDir, "src", "shim", "webpack", "common.ts"),
                },
            });

            const sha256 = sha256Hex(outfile);
            const url = `${downloadBase}${name}.js`;

            return {
                name,
                externalEntry: {
                    name,
                    description: manifest.description,
                    ...(manifest.warning ? { warning: manifest.warning } : {}),
                    ...(manifest.platform ? { platform: manifest.platform } : {}),
                    format: "js",
                    url,
                    sha256,
                },
                catalogEntry: {
                    name,
                    description: manifest.description,
                    version: manifest.version,
                    author: manifest.author,
                    permissions: manifest.permissions ?? [],
                    category: CATEGORY_MAP[name] ?? "Utilities",
                    builtinOverlap: OVERLAP_BUILTINS.has(name),
                    file: `${name}.js`,
                    url: `https://github.com/${REPO_SLUG}/releases/latest/download/${name}.js`,
                    sha256,
                },
            };
        })
    );

    for (const item of builtItems) {
        if (!item) continue;
        externalEntries.push(item.externalEntry);
        catalogEntries.push(item.catalogEntry);
        console.log(`Built dist/${item.name}.js`);
    }

    fs.writeFileSync(
        path.join(distDir, "external.json"),
        JSON.stringify(externalEntries, null, 2) + "\n"
    );
    fs.writeFileSync(
        path.join(docsDir, "catalog.json"),
        JSON.stringify(catalogEntries, null, 2) + "\n"
    );

    console.log(`Wrote dist/external.json and docs/catalog.json (${externalEntries.length} plugins)`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
