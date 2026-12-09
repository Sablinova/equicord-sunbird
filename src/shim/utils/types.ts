import { EquicordCommand, registerEquicordCommand } from "../api/Commands";
import {
    addMessagePreEditListener,
    addMessagePreSendListener,
    MessageEditListener,
    MessageSendListener,
    removeMessagePreEditListener,
    removeMessagePreSendListener,
} from "../api/MessageEvents";
import { DefinedSettings, registerPluginSettings, SettingsDefinition } from "../api/Settings";
import { Logger } from "./Logger";

const log = new Logger("Shim:Plugin");

export { OptionType } from "../api/Settings";

export const Devs: Record<string, { name: string; id: bigint }> = new Proxy(
    {},
    {
        get(_t, prop: string) {
            return { name: prop, id: 0n };
        },
    }
);

export const EquicordDevs = Devs;

export function makeRange(start: number, end: number, step = 1): number[] {
    const out: number[] = [];
    for (let v = start; v <= end + 1e-9; v += step) {
        out.push(Math.round(v * 1000) / 1000);
    }
    return out;
}

export interface PluginAuthor {
    name: string;
    id: bigint | string;
}

export interface SimpleChatBarButton {
    label: string;
    iconSvg: string;
    tint?: number;
    onPress: () => void;
}

export interface PluginDef<TSettings extends SettingsDefinition = SettingsDefinition> {
    name: string;
    description: string;
    authors: PluginAuthor[];
    tags?: string[];
    dependencies?: string[];
    settings?: DefinedSettings<TSettings>;
    commands?: EquicordCommand[];
    onBeforeMessageSend?: MessageSendListener;
    onBeforeMessageEdit?: MessageEditListener;
    /** Optional Sunbird-friendly composer toggle button. */
    composerButton?: SimpleChatBarButton;
    /** Webpack/React patches are NOT supported in Discord Phoenix's Rust/GPUI runtime. */
    patches?: unknown[];
    /** Flux event listeners mapped automatically where `phoenix.gateway` exposes an equivalent. */
    flux?: Record<string, (event: any) => void>;
    start?(): void;
    stop?(): void;
    [key: string]: unknown;
}

const FLUX_TO_GATEWAY: Record<string, keyof Phoenix.GatewayPayloads> = {
    READY: "ready",
    USER_UPDATE: "userUpdate",
    MESSAGE_CREATE: "messageCreate",
    MESSAGE_UPDATE: "messageUpdate",
    MESSAGE_DELETE: "messageDelete",
    MESSAGE_DELETE_BULK: "messageDeleteBulk",
    GUILD_CREATE: "guildCreate",
    GUILD_EMOJIS_UPDATE: "guildEmojisUpdate",
};

/**
 * Equicord `definePlugin(...)` shim for Sunbird.
 * Bridges lifecycle hooks, `commands`, `onBeforeMessageSend`, `onBeforeMessageEdit`,
 * `flux` gateway events, and `settings` onto `phoenix.*`.
 */
export default function definePlugin<TSettings extends SettingsDefinition>(
    def: PluginDef<TSettings>
): PluginDef<TSettings> {
    if (def.settings) {
        registerPluginSettings(def.name, def.settings.store as Record<string, unknown>);
    }

    if (def.patches && def.patches.length > 0) {
        log.warn(
            `Plugin "${def.name}" declares ${def.patches.length} Webpack/React patch(es); skipped on Phoenix.`
        );
    }

    const removers: Array<() => void> = [];

    if (def.commands) {
        for (const cmd of def.commands) {
            removers.push(registerEquicordCommand(cmd));
        }
    }

    let boundSend: MessageSendListener | null = null;
    if (def.onBeforeMessageSend) {
        boundSend = def.onBeforeMessageSend.bind(def);
        addMessagePreSendListener(boundSend);
    }

    let boundEdit: MessageEditListener | null = null;
    if (def.onBeforeMessageEdit) {
        boundEdit = def.onBeforeMessageEdit.bind(def);
        addMessagePreEditListener(boundEdit);
    }

    if (def.flux) {
        for (const [fluxEvent, handler] of Object.entries(def.flux)) {
            const gatewayKey = FLUX_TO_GATEWAY[fluxEvent];
            const sig = gatewayKey ? phoenix.gateway[gatewayKey] : undefined;
            if (sig) {
                phoenix.on(sig as Phoenix.Sig<unknown>, (payload) =>
                    handler.call(def, { message: payload, ...((payload as object) ?? {}) })
                );
            } else {
                log.warn(
                    `Plugin "${def.name}" Flux event "${fluxEvent}" has no automatic gateway mapping.`
                );
            }
        }
    }

    if (def.composerButton) {
        removers.push(
            phoenix.ui.addComposerButton({
                label: def.composerButton.label,
                icon: def.composerButton.iconSvg,
                tint: def.composerButton.tint,
                onPress: def.composerButton.onPress,
            })
        );
    }

    if (def.start) {
        try {
            def.start();
        } catch (err) {
            log.error(`Plugin "${def.name}" failed in start():`, err);
        }
    }

    phoenix.onUnload(() => {
        if (boundSend) removeMessagePreSendListener(boundSend);
        if (boundEdit) removeMessagePreEditListener(boundEdit);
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
