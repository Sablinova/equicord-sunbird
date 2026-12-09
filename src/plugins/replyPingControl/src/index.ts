import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const settings = definePluginSettings({
    alwaysPingOnReply: {
        type: OptionType.BOOLEAN,
        description: "Always get pinged when someone replies to your messages",
        default: false,
    },
    replyPingWhitelist: {
        type: OptionType.STRING,
        description: "Comma-separated list of User IDs to always receive reply pings from",
        default: "",
    },
    replyPingBlacklist: {
        type: OptionType.STRING,
        description: "Comma-separated list of User IDs to never receive reply pings from",
        default: "",
    },
});

let currentUser: Phoenix.CurrentUser | null = null;
const messageAuthors = new Map<string, string>();

function rememberAuthor(messageId: string, authorId: string): void {
    messageAuthors.set(messageId, authorId);
    if (messageAuthors.size > 5000) {
        const oldest = messageAuthors.keys().next().value;
        if (oldest) messageAuthors.delete(oldest);
    }
}

void phoenix.discord
    .me()
    .then((u) => {
        if (u) currentUser = u;
    })
    .catch(() => {});

function parseIds(csv: string): Set<string> {
    return new Set(
        csv
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
    );
}

export default definePlugin({
    name: "ReplyPingControl",
    description: "Control whether to always or never get pinged on message replies",
    authors: [EquicordDevs.ant0n, EquicordDevs.MrDiamond, EquicordDevs.keircn],
    settings,
    start() {
        phoenix.on(phoenix.gateway.ready, (ready) => {
            currentUser = ready.user;
        });

        phoenix.hook(phoenix.gateway.messageCreate, {
            before(message) {
                rememberAuthor(message.id, message.author.id);
                if (!currentUser || message.author.id === currentUser.id) return;

                const refId = message.message_reference?.message_id;
                const refAuthorId =
                    message.referenced_message?.author?.id ??
                    (refId ? messageAuthors.get(refId) : undefined);

                if (refAuthorId !== currentUser.id) return;

                const blacklist = parseIds(settings.store.replyPingBlacklist);
                if (blacklist.has(message.author.id)) {
                    message.mentions = message.mentions.filter((m) => m.id !== currentUser!.id);
                    return message;
                }

                const whitelist = parseIds(settings.store.replyPingWhitelist);
                if (settings.store.alwaysPingOnReply || whitelist.has(message.author.id)) {
                    if (!message.mentions.some((m) => m.id === currentUser!.id)) {
                        message.mentions.push(currentUser);
                    }
                    return message;
                }

                message.mentions = message.mentions.filter((m) => m.id !== currentUser!.id);
                return message;
            },
        });
    },
});
