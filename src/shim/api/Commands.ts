import { Logger } from "../utils/Logger";

const log = new Logger("Shim:Commands");

export const enum ApplicationCommandInputType {
    BUILT_IN = 0,
    BUILT_IN_TEXT = 1,
    BUILT_IN_INTEGRATION = 2,
    BOT = 3,
    PLACEHOLDER = 4,
}

export const enum ApplicationCommandOptionType {
    SUB_COMMAND = 1,
    SUB_COMMAND_GROUP = 2,
    STRING = 3,
    INTEGER = 4,
    BOOLEAN = 5,
    USER = 6,
    CHANNEL = 7,
    ROLE = 8,
    MENTIONABLE = 9,
    NUMBER = 10,
    ATTACHMENT = 11,
}

export interface CommandOptionChoice {
    name: string;
    value: string | number;
    label?: string;
}

export interface CommandOption {
    name: string;
    description: string;
    type: ApplicationCommandOptionType;
    required?: boolean;
    choices?: CommandOptionChoice[];
}

export interface CommandArgument {
    name: string;
    value: string | number | boolean;
}

export interface EquicordCommandContext {
    channel: { id: string };
    guild?: { id: string };
    sendLocalMessage?: (content: string) => void;
}

export interface EquicordCommand {
    name: string;
    description: string;
    inputType?: ApplicationCommandInputType;
    options?: CommandOption[];
    execute(
        args: CommandArgument[],
        ctx: EquicordCommandContext
    ): { content?: string } | void | Promise<{ content?: string } | void>;
}

export const OptionalMessageOption: CommandOption = {
    name: "message",
    description: "Optional message text",
    type: ApplicationCommandOptionType.STRING,
    required: false,
};

export const RequiredMessageOption: CommandOption = {
    name: "message",
    description: "Message text",
    type: ApplicationCommandOptionType.STRING,
    required: true,
};

let activeReplyFn: ((text: string) => void) | null = null;

/**
 * Sends a local-only message (equivalent to Vencord/Equicord `sendBotMessage`).
 * Uses `phoenix.messages.addLocal` when `"messages"` permission is present, falling back
 * to the active command `ctx.reply` callback when executing inside a slash command.
 */
export function sendBotMessage(channelId: string, msg: { content?: string }): void {
    const content = msg.content ?? "";
    if (!content) return;

    if (typeof phoenix.messages !== "undefined" && channelId) {
        phoenix.messages.addLocal(channelId, content);
        return;
    }

    if (activeReplyFn) {
        activeReplyFn(content);
        return;
    }

    phoenix.ui.toast(content);
}

function mapOptionType(type: ApplicationCommandOptionType): Phoenix.CommandOption["type"] {
    switch (type) {
        case ApplicationCommandOptionType.INTEGER:
            return "integer";
        case ApplicationCommandOptionType.NUMBER:
            return "number";
        case ApplicationCommandOptionType.BOOLEAN:
            return "boolean";
        case ApplicationCommandOptionType.USER:
            return "user";
        case ApplicationCommandOptionType.CHANNEL:
            return "channel";
        case ApplicationCommandOptionType.ROLE:
            return "role";
        default:
            return "text";
    }
}

/**
 * Extracts a named argument from Equicord-style `args` array.
 */
export function findOption<T = string>(
    args: CommandArgument[],
    name: string,
    fallback?: T
): T {
    const hit = args.find((a) => a.name === name);
    return (hit !== undefined ? (hit.value as unknown as T) : fallback) as T;
}

/**
 * Registers an Equicord command definition onto `phoenix.commands.register`.
 * Normalizes command and option names to match Sunbird's `arguments::validate` rules.
 */
export function registerEquicordCommand(cmd: EquicordCommand): Phoenix.Remover {
    const normalizedName = cmd.name.trim().toLowerCase().replace(/\s+/g, "-");
    const mappedOptions: Phoenix.CommandOption[] | undefined = cmd.options
        ?.map((opt) => ({
            name: opt.name.trim().toLowerCase().replace(/\s+/g, "-").slice(0, 32),
            description: (opt.description || opt.name).trim().slice(0, 100),
            type: mapOptionType(opt.type),
            required: Boolean(opt.required),
        }))
        .sort((a, b) => Number(b.required) - Number(a.required));

    const primaryOptionName = mappedOptions?.[0]?.name ?? "input";

    return phoenix.commands.register({
        name: normalizedName,
        description: cmd.description.trim().slice(0, 100),
        options: mappedOptions && mappedOptions.length > 0 ? mappedOptions : undefined,
        execute(rawArgs, ctx) {
            let parsedArgs: CommandArgument[];
            if (ctx.options && Object.keys(ctx.options).length > 0) {
                parsedArgs = Object.entries(ctx.options).map(([name, value]) => ({
                    name,
                    value,
                }));
            } else {
                parsedArgs = rawArgs ? [{ name: primaryOptionName, value: rawArgs }] : [];
            }

            const shimCtx: EquicordCommandContext = {
                channel: { id: ctx.channelId ?? "" },
                sendLocalMessage(content: string) {
                    ctx.reply(content);
                },
            };

            const prevReply = activeReplyFn;
            activeReplyFn = (text: string) => ctx.reply(text);

            try {
                const result = cmd.execute(parsedArgs, shimCtx);
                if (result && typeof (result as Promise<unknown>).then === "function") {
                    return (result as Promise<{ content?: string } | void>)
                        .then((resolved) => {
                            if (resolved?.content) {
                                if (
                                    cmd.inputType !== ApplicationCommandInputType.BOT &&
                                    ctx.channelId &&
                                    typeof phoenix.discord?.post === "function"
                                ) {
                                    return phoenix.discord
                                        .post(`/channels/${ctx.channelId}/messages`, {
                                            content: resolved.content,
                                        })
                                        .then(() => undefined);
                                }
                                ctx.reply(resolved.content);
                            }
                            return undefined;
                        })
                        .catch((err) => {
                            log.error(`Async command /${normalizedName} failed:`, err);
                            ctx.reply(`Command failed: ${String(err)}`);
                        })
                        .finally(() => {
                            activeReplyFn = prevReply;
                        });
                }

                const syncResult = result as { content?: string } | void;
                activeReplyFn = prevReply;
                if (syncResult?.content) {
                    return syncResult.content;
                }
            } catch (err) {
                activeReplyFn = prevReply;
                log.error(`Command /${normalizedName} failed:`, err);
                ctx.reply(`Command failed: ${String(err)}`);
            }
        },
    });
}
