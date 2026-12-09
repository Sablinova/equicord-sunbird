import { EquicordCommand, registerEquicordCommand } from "../api/Commands";
import { DefinedSettings, SettingsDefinition } from "../api/Settings";
import { Logger } from "./Logger";

const log = new Logger("Shim:Plugin");

export interface PluginAuthor {
    name: string;
    id: bigint | string;
}

export interface PluginDef<TSettings extends SettingsDefinition = SettingsDefinition> {
    name: string;
    description: string;
    authors: PluginAuthor[];
    settings?: DefinedSettings<TSettings>;
    commands?: EquicordCommand[];
    /** Webpack/React patches are NOT supported in Discord Phoenix's Rust/GPUI runtime. */
    patches?: unknown[];
    /** Flux event listeners (partially mappable via `phoenix.on(phoenix.gateway.*)`). */
    flux?: Record<string, (event: unknown) => void>;
    start?(): void;
    stop?(): void;
}

/**
 * Equicord `definePlugin(...)` shim for Sunbird.
 * Executes `start()`, registers `commands`, hooks `stop()` into `phoenix.onUnload`, and logs
 * explicit warnings if a plugin relies on Webpack `patches` or unmapped Flux handlers.
 */
export default function definePlugin<TSettings extends SettingsDefinition>(
    def: PluginDef<TSettings>
): PluginDef<TSettings> {
    if (def.patches && def.patches.length > 0) {
        log.warn(
            `Plugin "${def.name}" declares ${def.patches.length} Webpack/React patch(es). ` +
                `Discord Phoenix is native Rust/GPUI (no Webpack/React); patches are skipped.`
        );
    }

    if (def.flux && Object.keys(def.flux).length > 0) {
        log.warn(
            `Plugin "${def.name}" declares Flux handlers (${Object.keys(def.flux).join(", ")}). ` +
                `Map them to phoenix.on(phoenix.gateway.*) directly where supported.`
        );
    }

    const removers: Phoenix.Remover[] = [];
    if (def.commands) {
        for (const cmd of def.commands) {
            removers.push(registerEquicordCommand(cmd));
        }
    }

    if (def.start) {
        try {
            def.start();
        } catch (err) {
            log.error(`Plugin "${def.name}" failed in start():`, err);
        }
    }

    phoenix.onUnload(() => {
        for (const remove of removers) {
            remove();
        }
        if (def.stop) {
            try {
                def.stop();
            } catch (err) {
                log.error(`Plugin "${def.name}" failed in stop():`, err);
            }
        }
    });

    return def;
}
