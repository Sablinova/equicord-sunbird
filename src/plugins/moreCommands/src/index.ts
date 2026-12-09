import {
    ApplicationCommandInputType,
    ApplicationCommandOptionType,
    findOption,
} from "@api/Commands";
import definePlugin from "@utils/types";

function mockText(input: string): string {
    let out = "";
    let upper = false;
    for (const ch of input) {
        if (/[a-z]/i.test(ch)) {
            out += upper ? ch.toUpperCase() : ch.toLowerCase();
            upper = !upper;
        } else {
            out += ch;
        }
    }
    return out;
}

function appendSuffix(text: string, suffix: string): string {
    return text ? `${text} ${suffix}` : suffix;
}

export default definePlugin({
    name: "MoreCommands",
    description: "Adds common chat text commands (/shrug, /tableflip, /unflip, /lenny, /mock)",
    authors: [{ name: "Equicord-Sunbird", id: "0" }],
    commands: [
        {
            name: "shrug",
            description: "Appends ¯\\_(ツ)_/¯ to your message",
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [
                {
                    name: "message",
                    description: "Optional text before the shrug",
                    type: ApplicationCommandOptionType.STRING,
                },
            ],
            execute: (args) => ({
                content: appendSuffix(findOption(args, "message", ""), "¯\\_(ツ)_/¯"),
            }),
        },
        {
            name: "tableflip",
            description: "Appends (╯°□°)╯︵ ┻━┻ to your message",
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [
                {
                    name: "message",
                    description: "Optional text before the tableflip",
                    type: ApplicationCommandOptionType.STRING,
                },
            ],
            execute: (args) => ({
                content: appendSuffix(findOption(args, "message", ""), "(╯°□°)╯︵ ┻━┻"),
            }),
        },
        {
            name: "unflip",
            description: "Appends ┬─┬ノ( º _ ºノ) to your message",
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [
                {
                    name: "message",
                    description: "Optional text before the unflip",
                    type: ApplicationCommandOptionType.STRING,
                },
            ],
            execute: (args) => ({
                content: appendSuffix(findOption(args, "message", ""), "┬─┬ノ( º _ ºノ)"),
            }),
        },
        {
            name: "lenny",
            description: "Appends ( ͡° ͜ʖ ͡°) to your message",
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [
                {
                    name: "message",
                    description: "Optional text before lenny",
                    type: ApplicationCommandOptionType.STRING,
                },
            ],
            execute: (args) => ({
                content: appendSuffix(findOption(args, "message", ""), "( ͡° ͜ʖ ͡°)"),
            }),
        },
        {
            name: "mock",
            description: "Alternates upper/lower case on your message",
            inputType: ApplicationCommandInputType.BUILT_IN_TEXT,
            options: [
                {
                    name: "message",
                    description: "Text to mock",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute: (args) => ({
                content: mockText(findOption(args, "message", "")),
            }),
        },
    ],
});
