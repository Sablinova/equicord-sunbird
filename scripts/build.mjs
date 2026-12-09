import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const pluginsDir = path.join(rootDir, "src", "plugins");
const distDir = path.join(rootDir, "dist");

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

async function main() {
    fs.mkdirSync(distDir, { recursive: true });
    const entries = fs
        .readdirSync(pluginsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort();

    for (const name of entries) {
        const pluginDir = path.join(pluginsDir, name);
        const entryPoint = path.join(pluginDir, "src", "index.ts");
        const manifestPath = path.join(pluginDir, "manifest.ts");

        if (!fs.existsSync(entryPoint) || !fs.existsSync(manifestPath)) {
            console.warn(`Skipping ${name}: missing src/index.ts or manifest.ts`);
            continue;
        }

        const manifest = await readManifest(manifestPath);
        const banner = formatManifestBanner(manifest);

        await build({
            entryPoints: [entryPoint],
            outfile: path.join(distDir, `${name}.js`),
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

        console.log(`Built dist/${name}.js`);
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
