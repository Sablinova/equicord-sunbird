import {
    ApplicationCommandInputType,
    ApplicationCommandOptionType,
    findOption,
    OptionalMessageOption,
    RequiredMessageOption,
    sendBotMessage,
} from "@api/Commands";
import {
    addMessagePreEditListener,
    addMessagePreSendListener,
    MessageEditListener,
    MessageSendListener,
    removeMessagePreEditListener,
    removeMessagePreSendListener,
} from "@api/MessageEvents";
import { definePluginSettings } from "@api/Settings";
import { sleep } from "@utils/misc";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const settings = definePluginSettings({
    addFreakyEnding: {
        type: OptionType.BOOLEAN,
        description: "Add 👅 or ❤️ at the end of /freaky output",
        default: false,
    },
    uwuEveryMessage: {
        type: OptionType.BOOLEAN,
        description: "Uwuify every message you send or edit",
        default: false,
    },
});

function mockText(input: string): string {
    let out = "";
    for (let i = 0; i < input.length; i++) {
        out += i % 2 ? input[i].toUpperCase() : input[i].toLowerCase();
    }
    return out;
}

const FREAKY_MAP: Record<string, string> = {
    q: "𝓺", w: "𝔀", e: "𝓮", r: "𝓻", t: "𝓽", y: "𝔂", u: "𝓾", i: "𝓲", o: "𝓸", p: "𝓹",
    a: "𝓪", s: "𝓼", d: "𝓭", f: "𝓯", g: "𝓰", h: "𝓱", j: "𝓳", k: "𝓴", l: "𝓵", z: "𝔃",
    x: "𝔁", c: "𝓬", v: "𝓿", b: "𝓫", n: "𝓷", m: "𝓶", Q: "𝓠", W: "𝓦", E: "𝓔", R: "𝓡",
    T: "𝓣", Y: "𝓨", U: "𝓤", I: "𝓘", O: "𝓞", P: "𝓟", A: "𝓐", S: "𝓢", D: "𝓓", F: "𝓕",
    G: "𝓖", H: "𝓗", J: "𝓙", K: "𝓚", L: "𝓛", Z: "𝓩", X: "𝓧", C: "𝓒", V: "𝓥", B: "𝓑",
    N: "𝓝", M: "𝓜",
};

function makeFreaky(text: string): string {
    let out = Array.from(text.trim() || "freaky")
        .map((c) => FREAKY_MAP[c] || c)
        .join("");
    if (settings.store.addFreakyEnding) {
        out += Math.random() < 0.25 ? " 👅" : " ❤️";
    }
    return out;
}

const MORSE_MAP: Record<string, string> = {
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.",
    G: "--.", H: "....", I: "..", J: ".---", K: "-.-", L: ".-..",
    M: "--", N: "-.", O: "---", P: ".--.", Q: "--.-", R: ".-.",
    S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
    Y: "-.--", Z: "--..",
    "0": "-----", "1": ".----", "2": "..---", "3": "...--", "4": "....-",
    "5": ".....", "6": "-....", "7": "--...", "8": "---..", "9": "----.",
    " ": "/",
};

const REVERSED_MORSE_MAP: Record<string, string> = Object.fromEntries(
    Object.entries(MORSE_MAP).map(([k, v]) => [v, k])
);

const isMorse = (text: string): boolean => /^[.\-/ ]+$/.test(text);
const toMorse = (text: string): string =>
    text
        .toUpperCase()
        .split("")
        .map((c) => MORSE_MAP[c] ?? "")
        .join(" ");
const fromMorse = (text: string): string => {
    const raw = text
        .split(" ")
        .map((code) => REVERSED_MORSE_MAP[code] ?? "")
        .join("")
        .toLowerCase();
    return raw.charAt(0).toUpperCase() + raw.slice(1);
};

const UWU_ENDINGS = [
    "rawr x3", "OwO", "UwU", "o.O", "-.-", ">w<", "(⑅˘꒳˘)", "(ꈍᴗꈍ)", "(˘ω˘)",
    "(U ᵕ U❁)", "σωσ", "òωó", "(///ˬ///✿)", "(U ﹏ U)", "( ͡o ω ͡o )", "ʘwʘ",
    ":3", "XD", "nyaa~~", "mya", ">_<", "😳", "🥺", "rawr", "^^", "^^;;",
    "(ˆ ﻌ ˆ)♡", "^•ﻌ•^", "/(^•ω•^)", "(✿oωo)",
];

const UWU_REPLACEMENTS: [string, string][] = [
    ["small", "smol"],
    ["cute", "kawaii"],
    ["fluff", "floof"],
    ["love", "luv"],
    ["stupid", "baka"],
    ["what", "nani"],
    ["meow", "nya"],
    ["hello", "hewwo"],
];

function uwuify(message: string): string {
    const tokens = message.match(/\S+|\s+/g);
    if (!tokens) return "";

    let answer = "";
    for (const token of tokens) {
        const isOneChar = token.length === 1 || token.split("").every((c) => c === token[0]);
        if (isOneChar || token.startsWith("https://") || token.startsWith("http://")) {
            answer += token;
            continue;
        }
        let replaced = false;
        let current = token;
        for (const [from, to] of UWU_REPLACEMENTS) {
            const re = new RegExp(`\\b${from}\\b`, "gi");
            if (re.test(current)) {
                current = current.replace(re, to);
                replaced = true;
            }
        }
        answer += replaced ? current : token.replace(/n(?=[aeo])/g, "ny").replace(/[lr]/g, "w");
    }

    const ending = UWU_ENDINGS[Math.floor(Math.random() * UWU_ENDINGS.length)];
    return `${answer} ${ending}`;
}

const KAOMOJI_COMMANDS: [string, string][] = [
    ["shrug", "¯\\_(ツ)_/¯"],
    ["tableflip", "(╯°□°)╯︵ ┻━┻"],
    ["unflip", "┬─┬ノ( º _ ºノ)"],
    ["lenny", "( ͡° ͜ʖ ͡°)"],
    ["dissatisfaction", "＞﹏＜"],
    ["smug", "ಠ_ಠ"],
    ["happy", "ヽ(´▽`)/"],
    ["crying", "ಥ_ಥ"],
    ["angry", "ヽ(｀Д´)ﾉ"],
    ["anger", "ヽ(ｏ`皿′ｏ)ﾉ"],
    ["joy", "<(￣︶￣)>"],
    ["blush", "૮ ˶ᵔ ᵕ ᵔ˶ ა"],
    ["confused", "(•ิ_•ิ)?"],
    ["sleeping", "(ᴗ_ᴗ)"],
    ["laughing", "o(≧▽≦)o"],
    ["giving", "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧"],
    ["peace", "✌(◕‿-)✌"],
    ["ending1", "Ꮺ ָ࣪ ۰ ͙⊹"],
    ["uwu", "(>⩊<)"],
    ["comfy", "(─‿‿─)♡"],
    ["lovehappy", "(*≧ω≦*)"],
    ["loveee", "(⁄ ⁄>⁄ ▽ ⁄<⁄ ⁄)"],
    ["give", "(ノ= ⩊ = )ノ"],
    ["lovegive", "ღゝ◡╹)ノ♡"],
    ["music", "(￣▽￣)/♫•¨•.¸¸♪"],
    ["stars", ".𖥔 ݁ ˖๋ ࣭ ⭑"],
    ["lovegiving", "⸜(｡˃ ᵕ ˂ )⸝♡"],
];

let cachedUserId: string | null = null;
void phoenix.discord
    .me()
    .then((u) => {
        if (u?.id) cachedUserId = u.id;
    })
    .catch(() => {});

const preSend: MessageSendListener = (_cid, msg) => {
    if (settings.store.uwuEveryMessage && msg.content.trim()) {
        msg.content = uwuify(msg.content);
    }
};

const preEdit: MessageEditListener = (_cid, _mid, msg) => {
    if (settings.store.uwuEveryMessage && msg.content.trim()) {
        msg.content = uwuify(msg.content);
    }
};

export default definePlugin({
    name: "MoreCommands",
    description: "Adds various fun and utility slash commands from Equicord",
    authors: [EquicordDevs.Arjix, EquicordDevs.Samwich, EquicordDevs.thororen],
    settings,
    start() {
        addMessagePreSendListener(preSend);
        addMessagePreEditListener(preEdit);
    },
    stop() {
        removeMessagePreSendListener(preSend);
        removeMessagePreEditListener(preEdit);
    },
    commands: [
        {
            name: "gettime",
            description: "Returns the current local time",
            execute: () => ({ content: `> **Current Time**: ${new Date().toLocaleString()}` }),
        },
        {
            name: "choose",
            description: "Randomly chooses from comma-separated options",
            options: [
                {
                    name: "choices",
                    description: "Comma-separated list of choices",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args) {
                const list = findOption(args, "choices", "")
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean);
                const pick = list[Math.floor(Math.random() * list.length)] ?? "(nothing)";
                return { content: `I choose: ${pick}` };
            },
        },
        {
            name: "rolldice",
            description: "Roll a die with the specified number of sides",
            options: [RequiredMessageOption],
            execute(args) {
                const sides = Math.max(1, parseInt(findOption(args, "message", "6"), 10) || 6);
                const roll = Math.floor(Math.random() * sides) + 1;
                return { content: `You rolled a ${roll}!` };
            },
        },
        {
            name: "flipcoin",
            description: "Flips a coin and returns heads or tails",
            execute: () => ({
                content: `The coin landed on: ${Math.random() < 0.5 ? "Heads" : "Tails"}`,
            }),
        },
        {
            name: "ask",
            description: "Ask a yes/no question and get an answer",
            options: [RequiredMessageOption],
            execute(args) {
                const q = findOption(args, "message", "");
                const responses = [
                    "Yes",
                    "No",
                    "Maybe",
                    "Ask again later",
                    "Definitely not",
                    "It is certain",
                ];
                const answer = responses[Math.floor(Math.random() * responses.length)];
                return { content: `${q} - ${answer}` };
            },
        },
        {
            name: "randomnumber",
            description: "Generates a random integer between min and max",
            options: [
                {
                    name: "min",
                    description: "Minimum value",
                    type: ApplicationCommandOptionType.INTEGER,
                    required: true,
                },
                {
                    name: "max",
                    description: "Maximum value",
                    type: ApplicationCommandOptionType.INTEGER,
                    required: true,
                },
            ],
            execute(args) {
                const min = parseInt(String(findOption(args, "min", "0")), 10) || 0;
                const max = parseInt(String(findOption(args, "max", "100")), 10) || 100;
                const lo = Math.min(min, max);
                const hi = Math.max(min, max);
                const num = Math.floor(Math.random() * (hi - lo + 1)) + lo;
                return { content: `Random number between ${lo} and ${hi}: ${num}` };
            },
        },
        {
            name: "wordcount",
            description: "Counts the number of words in a message (local)",
            inputType: ApplicationCommandInputType.BOT,
            options: [RequiredMessageOption],
            execute(args, ctx) {
                const text = findOption(args, "message", "").trim();
                const count = text ? text.split(/\s+/).length : 0;
                sendBotMessage(ctx.channel.id, { content: `The message contains ${count} words.` });
            },
        },
        {
            name: "countdown",
            description: "Starts a local countdown from 1-10",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "number",
                    description: "Number to countdown from (max 10)",
                    type: ApplicationCommandOptionType.INTEGER,
                    required: true,
                },
            ],
            async execute(args, ctx) {
                const count = Math.min(Math.max(parseInt(String(findOption(args, "number", "5")), 10) || 5, 1), 10);
                sendBotMessage(ctx.channel.id, { content: `Starting countdown from ${count}...` });
                for (let i = count; i >= 0; i--) {
                    await sleep(1000);
                    sendBotMessage(ctx.channel.id, { content: i === 0 ? "🎉 Go! 🎉" : `${i}...` });
                }
            },
        },
        {
            name: "ping",
            description: "Pings the client locally",
            inputType: ApplicationCommandInputType.BOT,
            execute(_args, ctx) {
                sendBotMessage(ctx.channel.id, { content: "Pong!" });
            },
        },
        {
            name: "echo",
            description: "Sends a local-only message",
            inputType: ApplicationCommandInputType.BOT,
            options: [OptionalMessageOption],
            execute(args, ctx) {
                sendBotMessage(ctx.channel.id, { content: findOption(args, "message", "(nothing)") });
            },
        },
        {
            name: "mock",
            description: "mOcK PeOpLe",
            options: [RequiredMessageOption],
            execute: (args) => ({ content: mockText(findOption(args, "message", "")) }),
        },
        {
            name: "slap",
            description: "Slap someone around a bit with a large trout",
            options: [
                {
                    name: "victim",
                    description: "Thing to slap",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args) {
                const victim = findOption(args, "victim", "someone");
                const actor = cachedUserId ? `<@${cachedUserId}>` : "Someone";
                return { content: `${actor} slaps ${victim} around a bit with a large trout` };
            },
        },
        {
            name: "freaky",
            description: "Converts text into cursive mathematical script",
            options: [RequiredMessageOption],
            execute: (args) => ({ content: makeFreaky(findOption(args, "message", "")) }),
        },
        {
            name: "morse",
            description: "Translate to or from Morse code",
            options: [
                {
                    name: "text",
                    description: "Text or Morse code to convert",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args) {
                const input = findOption(args, "text", "");
                return { content: isMorse(input) ? fromMorse(input) : toMorse(input) };
            },
        },
        {
            name: "uwuify",
            description: "Uwuifies your message",
            options: [RequiredMessageOption],
            execute: (args) => ({ content: uwuify(findOption(args, "message", "")) }),
        },
        {
            name: "randomanimal",
            description: "Fetches a random cat or dog picture",
            options: [
                {
                    name: "animal",
                    description: "cat or dog",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            async execute(args, ctx) {
                const animal = findOption(args, "animal", "cat").toLowerCase();
                const endpoint =
                    animal === "dog"
                        ? "https://api.thedogapi.com/v1/images/search"
                        : "https://api.thecatapi.com/v1/images/search";
                try {
                    const res = await phoenix.fetch(endpoint);
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    const data = res.json<{ url?: string }[]>();
                    if (data?.[0]?.url) return { content: data[0].url };
                } catch {
                    sendBotMessage(ctx.channel.id, {
                        content: "Sorry, couldn't fetch an animal picture right now.",
                    });
                }
            },
        },
        {
            name: "nekos",
            description: "Send a random neko image",
            async execute(_args, ctx) {
                try {
                    const res = await phoenix.fetch("https://nekos.best/api/v2/neko");
                    const data = res.json<{ results?: { url?: string }[] }>();
                    const url = data?.results?.[0]?.url;
                    if (url) return { content: url };
                } catch {
                    sendBotMessage(ctx.channel.id, { content: "Failed to fetch neko image." });
                }
            },
        },
        ...KAOMOJI_COMMANDS.map(([name, suffix]) => ({
            name,
            description: suffix,
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [OptionalMessageOption],
            execute: (args: { name: string; value: string | number | boolean }[]) => {
                const msg = String(findOption(args, "message", "")).trim();
                return { content: msg ? `${msg} ${suffix}` : suffix };
            },
        })),
    ],
});
