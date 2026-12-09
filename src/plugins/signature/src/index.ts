import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const SIGNATURE_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 21.333"><path fill="currentColor" d="M2 4.621a.5.5 0 0 1 .854-.353l6.01 6.01c.126.126.17.31.15.487a2 2 0 1 0 1.751-1.751a.59.59 0 0 1-.487-.15l-6.01-6.01A.5.5 0 0 1 4.62 2H11a9 9 0 0 1 8.468 12.054l2.24 2.239a1 1 0 0 1 0 1.414l-4 4a1 1 0 0 1-1.415 0l-2.239-2.239A9 9 0 0 1 2 11z"/></svg>';

const settings = definePluginSettings({
    name: {
        type: OptionType.STRING,
        description: "The signature that will be added to the end of your messages",
        default: "a chronic discord user",
    },
    textHeader: {
        type: OptionType.STRING,
        description: "What header to preface text with",
        default: ">",
    },
    showIcon: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show an icon for toggling the plugin in the composer",
    },
    isEnabled: {
        type: OptionType.BOOLEAN,
        description: "Toggle functionality",
        default: true,
    },
});

function appendSignature(input: string): string {
    const header = settings.store.textHeader ? `${settings.store.textHeader} ` : "";
    return `${input}\n${header}${settings.store.name}`;
}

let buttonRemover: Phoenix.ButtonRemover | null = null;

function syncButton(): void {
    if (!buttonRemover) return;
    buttonRemover.update({
        label: settings.store.isEnabled ? "Disable Signature" : "Enable Signature",
        tint: settings.store.isEnabled ? 0xff23a55a : null,
    });
}

export default definePlugin({
    name: "Signature",
    description: "Automated fingerprint/end text",
    authors: [EquicordDevs.Ven, EquicordDevs.KrystalSkull],
    settings,
    onBeforeMessageSend(_channelId, msg) {
        if (settings.store.isEnabled && msg.content.trim()) {
            msg.content = appendSignature(msg.content);
        }
    },
    start() {
        if (settings.store.showIcon) {
            buttonRemover = phoenix.ui.addComposerButton({
                label: settings.store.isEnabled ? "Disable Signature" : "Enable Signature",
                icon: SIGNATURE_SVG,
                tint: settings.store.isEnabled ? 0xff23a55a : undefined,
                onPress() {
                    settings.store.isEnabled = !settings.store.isEnabled;
                    syncButton();
                    phoenix.ui.toast(
                        settings.store.isEnabled ? "Signature enabled!" : "Signature disabled!"
                    );
                },
            });
        }
    },
    stop() {
        buttonRemover?.();
        buttonRemover = null;
    },
    commands: [
        {
            name: "signature",
            description: "Toggle your signature",
            inputType: ApplicationCommandInputType.BUILT_IN,
            options: [
                {
                    name: "value",
                    description: "Toggle your signature (default toggles current state)",
                    required: false,
                    type: ApplicationCommandOptionType.BOOLEAN,
                },
            ],
            execute(args, ctx) {
                const explicit = findOption<boolean | string | undefined>(args, "value");
                if (explicit === undefined) {
                    settings.store.isEnabled = !settings.store.isEnabled;
                } else if (typeof explicit === "string") {
                    settings.store.isEnabled = explicit.toLowerCase() === "true";
                } else {
                    settings.store.isEnabled = Boolean(explicit);
                }
                syncButton();
                sendBotMessage(ctx.channel.id, {
                    content: settings.store.isEnabled ? "Signature enabled!" : "Signature disabled!",
                });
            },
        },
    ],
});
