import { addMessagePreSendListener, MessageSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const settings = definePluginSettings({
    blockedWords: {
        type: OptionType.STRING,
        description: "Strings not to capitalise (separate with comma and space)",
        default: "http, https, ok",
    },
});

const presendObject: MessageSendListener = (_, msg) => {
    const blockedWords = settings.store.blockedWords
        .split(",")
        .map((w) => w.trim().toLowerCase())
        .filter(Boolean);
    const sentences = msg.content.split(/(?<=[.!?]+['")\]]*)(\s+)/);

    msg.content = sentences
        .map((element, i) => {
            if (i % 2 === 1) return element;
            const lower = element.toLowerCase();
            if (blockedWords.some((word) => lower.startsWith(word))) {
                return element;
            }
            return element.charAt(0).toUpperCase() + element.slice(1);
        })
        .join("");
};

export default definePlugin({
    name: "WriteUpperCase",
    description: "Changes the first letter of each sentence in message inputs to uppercase",
    authors: [EquicordDevs.Samwich, EquicordDevs.KrystalSkull],
    settings,
    start() {
        addMessagePreSendListener(presendObject);
    },
    stop() {
        removeMessagePreSendListener(presendObject);
    },
});
