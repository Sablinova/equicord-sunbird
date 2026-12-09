import { definePluginSettings } from "@api/Settings";
import { showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";
import { RestAPI } from "@webpack/common";

const log = new Logger("SedEnhanced");

const SED_REGEX =
    /^s(?<sep>[/|$#@!])(?<match>(?!\1)(?:(?![^\\]\1).)*.|)\1(?<replace>(?!\1)(?:(?![^\\]\1).)*.|)\1?(?<modes>[rgmisudyv]*)$/;

const settings = definePluginSettings({
    regexByDefault: {
        description: "Inverts the `r` flag so omitting `r` uses regex mode and including `r` uses literal mode.",
        type: OptionType.BOOLEAN,
        default: false,
    },
});

interface CachedSelfMessage {
    id: string;
    content: string;
    hasAttachments: boolean;
}

const lastOwnMessageByChannel = new Map<string, CachedSelfMessage>();
let selfUserId: string | null = null;

void phoenix.discord
    .me()
    .then((u) => {
        if (u?.id) selfUserId = u.id;
    })
    .catch(() => {});

async function applySedEdit(
    channelId: string,
    groups: { match: string; replace: string; modes: string }
): Promise<void> {
    let target = lastOwnMessageByChannel.get(channelId);
    if (!target) {
        try {
            const res = await RestAPI.get({
                url: `/channels/${channelId}/messages`,
                query: { limit: 25 },
            });
            const list = Array.isArray(res.body) ? res.body : [];
            const found = list.find((m: any) => m?.author?.id === selfUserId);
            if (found) {
                target = {
                    id: found.id,
                    content: found.content ?? "",
                    hasAttachments: Array.isArray(found.attachments) && found.attachments.length > 0,
                };
            }
        } catch (err) {
            log.warn("Could not fetch recent channel messages:", err);
        }
    }

    if (!target) {
        showToast("No recent message from you found in this channel.");
        return;
    }

    let { match: pattern, replace, modes } = groups;
    const flags = modes.split("");
    const isRegex = flags.includes("r") !== settings.store.regexByDefault;

    if (!isRegex) {
        const escapeChars = /\\([*?+/])/g;
        pattern = pattern.replace(escapeChars, (_, x) => x);
        replace = replace.replace(escapeChars, (_, x) => x);
    }

    let find: string | RegExp = pattern;
    if (isRegex) {
        try {
            const regexFlags = flags.filter((f) => "gmisudyv".includes(f)).join("");
            find = new RegExp(pattern, regexFlags);
        } catch {
            showToast("Invalid regex in sed expression.");
            return;
        }
    }

    const replaced = flags.includes("g")
        ? typeof find === "string"
            ? target.content.split(find).join(replace)
            : target.content.replace(new RegExp(find.source, find.flags.includes("g") ? find.flags : `${find.flags}g`), replace)
        : target.content.replace(find, replace);

    try {
        if (!replaced.trim() && !target.hasAttachments) {
            await RestAPI.del({ url: `/channels/${channelId}/messages/${target.id}` });
            lastOwnMessageByChannel.delete(channelId);
        } else if (replaced !== target.content) {
            await RestAPI.patch({
                url: `/channels/${channelId}/messages/${target.id}`,
                body: { content: replaced },
            });
            target.content = replaced;
        }
    } catch (err) {
        log.error("Failed to apply sed edit:", err);
        showToast("Failed to edit previous message.");
    }
}

let sendRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "SedEnhanced",
    description: "Edit or delete your last message using s/find/replace/flags syntax.",
    authors: [EquicordDevs.dawn, EquicordDevs.Willow, EquicordDevs.kat],
    settings,
    start() {
        phoenix.on(phoenix.gateway.ready, (ready) => {
            selfUserId = ready.user.id;
        });

        phoenix.on(phoenix.gateway.messageCreate, (msg) => {
            if (selfUserId && msg.author.id === selfUserId) {
                lastOwnMessageByChannel.set(msg.channel_id, {
                    id: msg.id,
                    content: msg.content ?? "",
                    hasAttachments: Array.isArray(msg.attachments) && msg.attachments.length > 0,
                });
            }
        });

        phoenix.on(phoenix.gateway.messageUpdate, (msg) => {
            if (selfUserId && msg.author?.id === selfUserId) {
                lastOwnMessageByChannel.set(msg.channel_id, {
                    id: msg.id,
                    content: msg.content ?? "",
                    hasAttachments: Array.isArray(msg.attachments) && msg.attachments.length > 0,
                });
            }
        });

        sendRemover = phoenix.messages.onSend((text, ctx) => {
            const match = text.match(SED_REGEX);
            if (!match?.groups || !ctx.channelId) return;
            const { match: m, replace: r, modes } = match.groups;
            if (m === undefined || r === undefined || modes === undefined) return;
            void applySedEdit(ctx.channelId, { match: m, replace: r, modes });
            return false;
        });
    },
    stop() {
        sendRemover?.();
        sendRemover = null;
    },
});
