import { Logger } from "./utils/Logger";

const log = new Logger("Shim:Unsupported");

/**
 * Diagnostic helper for Equicord modules (`@webpack`, React DOM/JSX, CSS injection)
 * that do not exist in Discord Phoenix's native Rust/GPUI + QuickJS environment.
 */
export function unsupportedApi(apiName: string): never {
    const message =
        `Equicord API "${apiName}" requires Electron/Chromium/Webpack/React/DOM, ` +
        `which do not exist in Discord Phoenix (native Rust + GPUI). ` +
        `Port this capability to Sunbird's phoenix.* API or extend Sunbird's Rust runtime.`;
    log.error(message);
    throw new Error(message);
}
