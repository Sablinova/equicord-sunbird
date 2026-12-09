import { addMessagePreSendListener, MessageSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

interface WordMatch {
    word: string;
    startIndex: number;
}

const settings = definePluginSettings({
    isEnabled: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Enable or disable the Ingtoninator",
    },
    showIcon: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a composer button to toggle Ingtoninator",
    },
});

const isLegal = (word: string): boolean => {
    if (word === "i" || word === "I") return false;
    const last = word.slice(-1).toLowerCase();
    return !["a", "e", "o", "u", "y"].includes(last);
};

function getWords(text: string): WordMatch[] {
    const linkRanges = new Set<number>();
    for (const match of text.matchAll(/https?:\/\/[^\s]+\.[^\s]+/g)) {
        const start = match.index ?? 0;
        for (let i = start; i < start + match[0].length; i++) linkRanges.add(i);
    }
    return Array.from(text.matchAll(/[\p{L}]+/gu), (m) => ({
        word: m[0],
        startIndex: m.index ?? 0,
    })).filter((m) => !linkRanges.has(m.startIndex));
}

function chooseRandomWord(text: string): WordMatch | null {
    const words = getWords(text);
    while (words.length > 0) {
        const idx = Math.floor(Math.random() * words.length);
        const match = words[idx];
        if (!isLegal(match.word)) {
            words.splice(idx, 1);
            continue;
        }
        return match;
    }
    return null;
}

function ington(wordUpper: string): string {
    if (wordUpper.endsWith("INGTON")) return "";
    if (wordUpper.endsWith("INGTO")) return "N";
    if (wordUpper.endsWith("INGT")) return "ON";
    if (wordUpper.endsWith("ING")) return "TON";
    if (wordUpper.endsWith("IN")) return "GTON";
    if (wordUpper.endsWith("I")) return "NGTON";
    return "INGTON";
}

const handleMessage: MessageSendListener = (_channelId, message) => {
    if (!settings.store.isEnabled || !message.content.trim()) return;
    const wordMatch = chooseRandomWord(message.content);
    if (!wordMatch) return;

    const { word, startIndex } = wordMatch;
    const upper = word.toUpperCase();
    let suffix = ington(upper);
    if (word !== upper) suffix = suffix.toLowerCase();

    const idx = startIndex + word.length;
    message.content = message.content.slice(0, idx) + suffix + message.content.slice(idx);
};

let buttonRemover: Phoenix.ButtonRemover | null = null;

export default definePlugin({
    name: "Ingtoninator",
    description: "Suffixes 'ington' to a random word in your message",
    authors: [EquicordDevs.Equicord],
    settings,
    start() {
        addMessagePreSendListener(handleMessage);
        if (settings.store.showIcon) {
            buttonRemover = phoenix.ui.addComposerButton({
                label: settings.store.isEnabled ? "Ingtoninator: ON" : "Ingtoninator: OFF",
                tint: settings.store.isEnabled ? 0xff23a55a : undefined,
                onPress() {
                    settings.store.isEnabled = !settings.store.isEnabled;
                    buttonRemover?.update({
                        label: settings.store.isEnabled ? "Ingtoninator: ON" : "Ingtoninator: OFF",
                        tint: settings.store.isEnabled ? 0xff23a55a : null,
                    });
                    phoenix.ui.toast(
                        settings.store.isEnabled ? "Ingtoninator enabled" : "Ingtoninator disabled"
                    );
                },
            });
        }
    },
    stop() {
        removeMessagePreSendListener(handleMessage);
        buttonRemover?.();
        buttonRemover = null;
    },
});
