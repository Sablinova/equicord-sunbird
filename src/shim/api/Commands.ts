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

export interface CommandOption {
    name: string;
    description: string;
    type: ApplicationCommandOptionType;
    required?: boolean;
}

export interface CommandArgument {
    name: string;
    value: string;
}

export interface EquicordCommand {
    name: string;
    description: string;
    inputType?: ApplicationCommandInputType;
    options?: CommandOption[];
    execute(
        args: CommandArgument[],
        ctx: { channelId?: string | null; sendLocalMessage?: (content: string) => void }
    ): { content?: string } | void | Promise<{ content?: string } | void>;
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
    return (hit ? (hit.value as unknown as T) : fallback) as T;
}

/**
 * Registers an Equicord command definition onto `phoenix.commands.register`.
 * Uses `ctx.options` when provided by Desktop Phoenix, falling back to mapping raw `args`
 * onto the first declared option.
 */
export function registerEquicordCommand(cmd: EquicordCommand): Phoenix.Remover {
    const phoenixOptions: Phoenix.CommandOption[] | undefined = cmd.options?.map((opt) => ({
        name: opt.name.toLowerCase().slice(0, 32),
        description: opt.description,
        type: mapOptionType(opt.type),
        required: opt.required,
    }));

    const primaryOptionName = phoenixOptions?.[0]?.name ?? "input";

    return phoenix.commands.register({
        name: cmd.name,
        description: cmd.description,
        options: phoenixOptions,
        execute(rawArgs, ctx) {
            let parsedArgs: CommandArgument[];
            if (ctx.options && Object.keys(ctx.options).length > 0) {
                parsedArgs = Object.entries(ctx.options).map(([name, value]) => ({
                    name,
                    value: String(value),
                }));
            } else {
                parsedArgs = rawArgs ? [{ name: primaryOptionName, value: rawArgs }] : [];
            }

            const shimCtx = {
                channelId: ctx.channelId,
                sendLocalMessage(content: string) {
                    ctx.reply(content);
                },
            };

            const result = cmd.execute(parsedArgs, shimCtx);
            if (result && typeof (result as Promise<unknown>).then === "function") {
                return (result as Promise<{ content?: string } | void>).then((resolved) => {
                    if (resolved?.content) {
                        ctx.reply(resolved.content);
                    }
                });
            }

            const syncResult = result as { content?: string } | void;
            if (syncResult?.content) {
                return syncResult.content;
            }
        },
    });
}

export function warnUnsupportedCommandFeature(name: string, detail: string): void {
    log.warn(`Command "${name}" uses unsupported feature: ${detail}`);
}
