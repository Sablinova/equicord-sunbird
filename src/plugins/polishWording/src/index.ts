import { MessageSendListener } from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, makeRange, OptionType } from "@utils/types";

const settings = definePluginSettings({
    quickDisable: {
        type: OptionType.BOOLEAN,
        description: "Quick disable. Turns off message modifying without requiring reload.",
        default: false,
    },
    blockedWords: {
        type: OptionType.STRING,
        description: "Words that will not be capitalized (comma separated).",
        default: "",
    },
    fixApostrophes: {
        type: OptionType.BOOLEAN,
        description: "Ensure contractions contain apostrophes.",
        default: true,
    },
    expandContractions: {
        type: OptionType.BOOLEAN,
        description: "Expand contractions.",
        default: false,
    },
    fixCapitalization: {
        type: OptionType.BOOLEAN,
        description: "Capitalize sentences.",
        default: false,
    },
    fixPunctuation: {
        type: OptionType.BOOLEAN,
        description: "Punctate sentences.",
        default: false,
    },
    fixPunctuationFrequency: {
        type: OptionType.SLIDER,
        description: "Percent period frequency.",
        markers: makeRange(0, 100, 10),
        stickToMarkers: false,
        default: 100,
    },
});

const contractionsMap: Record<string, string> = {
    "wasn't": "was not",
    "can't": "cannot",
    "don't": "do not",
    "won't": "will not",
    "isn't": "is not",
    "aren't": "are not",
    "haven't": "have not",
    "hasn't": "has not",
    "hadn't": "had not",
    "doesn't": "does not",
    "didn't": "did not",
    "shouldn't": "should not",
    "wouldn't": "would not",
    "couldn't": "could not",
    "that's": "that is",
    "what's": "what is",
    "there's": "there is",
    "how's": "how is",
    "where's": "where is",
    "when's": "when is",
    "who's": "who is",
    "why's": "why is",
    "you'll": "you will",
    "i'll": "I will",
    "they'll": "they will",
    "it'll": "it will",
    "i'm": "I am",
    "you're": "you are",
    "they're": "they are",
    "he's": "he is",
    "she's": "she is",
    "i've": "I have",
    "you've": "you have",
    "we've": "we have",
    "they've": "they have",
    "you'd": "you would",
    "he'd": "he would",
    "she'd": "she would",
    "it'd": "it would",
    "we'd": "we would",
    "they'd": "they would",
    "y'all": "you all",
    "here's": "here is",
};

const missingApostropheMap: Record<string, string> = {};
for (const contraction of Object.keys(contractionsMap)) {
    missingApostropheMap[contraction.toLowerCase().replace(/'/g, "")] = contraction;
}

function getCapData(str: string): boolean[] {
    const out: boolean[] = [];
    for (const ch of str) {
        if (/[a-zA-Z]/.test(ch)) out.push(ch === ch.toUpperCase());
    }
    return out;
}

function restoreCap(str: string, data: boolean[]): string {
    let out = "";
    let idx = 0;
    for (const ch of str) {
        if (!/[a-zA-Z]/.test(ch)) {
            out += ch;
            continue;
        }
        out += data[idx] ? ch.toUpperCase() : ch.toLowerCase();
        if (idx < data.length - 1) idx++;
    }
    return out;
}

function ensureApostrophe(text: string): string {
    const keys = Object.keys(missingApostropheMap);
    if (keys.length === 0) return text;
    const re = new RegExp(`\\b(${keys.join("|")})\\b`, "gi");
    return text.replace(re, (match) => {
        const target = missingApostropheMap[match.toLowerCase()];
        return target ? restoreCap(target, getCapData(match)) : match;
    });
}

function expandAllContractions(text: string): string {
    const re = new RegExp(`\\b(${Object.keys(contractionsMap).join("|")})\\b`, "gi");
    return text.replace(re, (match) => {
        const target = contractionsMap[match.toLowerCase()];
        return target ? restoreCap(target, getCapData(match)) : match;
    });
}

function capitalize(text: string): string {
    const splitRegex = /([.?!]\s+|\n+)/;
    const parts = text.split(splitRegex);
    const blocked = (settings.store.blockedWords || "")
        .split(/,\s?/)
        .filter(Boolean)
        .map((w) => w.toLowerCase());

    let result = "";
    for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (!part) continue;
        if (i % 2 === 1) {
            result += part;
            continue;
        }
        const firstWord = part.match(/^\s*([\w'-]+)/)?.[1]?.toLowerCase() ?? "";
        if (!blocked.includes(firstWord) && !part.trimStart().startsWith("http")) {
            result += part.replace(/^(\s*)(\S)/, (_, ws, ch) => ws + ch.toUpperCase());
        } else {
            result += part;
        }
    }

    return result.replace(/\bi\b(?!\s+is\b)(?=['\s]|$)/g, "I");
}

function addPeriods(text: string): string {
    if (!text) return "";
    const urlRegex = /https?:\/\/\S+$|www\.\S+$/;
    const lines = text.split("\n");
    return lines
        .map((line, i) => {
            const trimmed = line.trimEnd();
            if (!trimmed) return i < lines.length - 1 ? "" : "";
            const last = trimmed.slice(-1);
            if (/[A-Za-z0-9]/.test(last) && !urlRegex.test(trimmed)) {
                return `${trimmed}.`;
            }
            return trimmed;
        })
        .join("\n");
}

function textProcessing(input: string): string {
    if (settings.store.quickDisable) return input;
    const codeBlocks: string[] = [];
    let text = input.replace(/```[\s\S]*?```|`[\s\S]*?`/g, (match) => {
        codeBlocks.push(match);
        return `__CODE_BLOCK_${codeBlocks.length - 1}__`;
    });

    if (settings.store.fixApostrophes || settings.store.expandContractions) {
        text = ensureApostrophe(text);
    }
    if (settings.store.fixCapitalization) text = capitalize(text);
    if (settings.store.fixPunctuation && Math.random() * 100 < settings.store.fixPunctuationFrequency) {
        text = addPeriods(text);
    }
    if (settings.store.expandContractions) text = expandAllContractions(text);

    return text.replace(/__CODE_BLOCK_(\d+)__/g, (_, idx) => codeBlocks[Number(idx)]);
}

const onBeforeMessageSend: MessageSendListener = (_channelId, msg) => {
    msg.content = textProcessing(msg.content);
};

export default definePlugin({
    name: "PolishWording",
    description: "Tweaks your messages to improve contractions, capitalization, and punctuation",
    authors: [EquicordDevs.Samwich, EquicordDevs.WKoA],
    settings,
    onBeforeMessageSend,
});
