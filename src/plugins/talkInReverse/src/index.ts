import { addMessagePreSendListener, MessageSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const REVERSE_SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path fill="currentColor" d="M482-160q-134 0-228-93t-94-227v-7l-36 36q-11 11-28 11t-28-11q-11-11-11-28t11-28l104-104q12-12 28-12t28 12l104 104q11 11 11 28t-11 28q-11 11-28 11t-28-11l-36-36v7q0 100 70.5 170T482-240q16 0 31.5-2t30.5-7q17-5 32 1t23 21q8 16 1.5 31.5T577-175q-23 8-47 11.5t-48 3.5Zm-4-560q-16 0-31.5 2t-30.5 7q-17 5-32.5-1T360-733q-8-15-1.5-30.5T381-784q24-8 48-12t49-4q134 0 228 93t94 227v7l36-36q11-11 28-11t28 11q11 11 11 28t-11 28L788-349q-12 12-28 12t-28-12L628-453q-11-11-11-28t11-28q11-11 28-11t28 11l36 36v-7q0-100-70.5-170T478-720Z"/></svg>';

const settings = definePluginSettings({
    enabled: {
        type: OptionType.BOOLEAN,
        description: "Reverse outgoing messages",
        default: false,
    },
    showComposerButton: {
        type: OptionType.BOOLEAN,
        description: "Show composer toggle button (reload plugin to apply)",
        default: true,
    },
});

const listener: MessageSendListener = (_channelId, msg) => {
    if (settings.store.enabled && msg.content) {
        msg.content = Array.from(msg.content).reverse().join("");
    }
};

let buttonRemover: Phoenix.ButtonRemover | null = null;

function syncButton(): void {
    if (!buttonRemover) return;
    const on = settings.store.enabled;
    buttonRemover.update({
        label: on ? "Disable Reverse Message" : "Enable Reverse Message",
        tint: on ? 0xff23a55a : null,
    });
}

export default definePlugin({
    name: "TalkInReverse",
    description: "Reverses the message content before sending it.",
    authors: [EquicordDevs.Tolgchu],
    settings,
    start() {
        addMessagePreSendListener(listener);
        if (settings.store.showComposerButton) {
            buttonRemover = phoenix.ui.addComposerButton({
                label: settings.store.enabled ? "Disable Reverse Message" : "Enable Reverse Message",
                icon: REVERSE_SVG,
                tint: settings.store.enabled ? 0xff23a55a : undefined,
                onPress() {
                    settings.store.enabled = !settings.store.enabled;
                    syncButton();
                    phoenix.ui.toast(
                        settings.store.enabled ? "TalkInReverse enabled" : "TalkInReverse disabled"
                    );
                },
            });
        }
    },
    stop() {
        removeMessagePreSendListener(listener);
        buttonRemover?.();
        buttonRemover = null;
    },
});
