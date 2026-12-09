import { Notifications } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";
import { StoreReaders } from "@webpack/common";

const settings = definePluginSettings({
    mentions: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Notify when someone @mentions you directly",
    },
    dms: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Notify for direct messages (DMs)",
    },
});

let selfUserId: string | null = null;
void phoenix.discord
    .me()
    .then((u) => {
        if (u?.id) selfUserId = u.id;
    })
    .catch(() => {});

function formatContent(message: Phoenix.GatewayMessage): string {
    let content = message.content || "";
    for (const user of message.mentions ?? []) {
        content = content.replace(new RegExp(`<@!?${user.id}>`, "g"), `@${user.username}`);
    }
    return content.length > 200 ? `${content.slice(0, 200)}...` : content;
}

export default definePlugin({
    name: "PingNotifications",
    description: "Customizable notifications with readable mention formatting",
    authors: [EquicordDevs.smuki],
    settings,
    start() {
        phoenix.on(phoenix.gateway.ready, (ready) => {
            selfUserId = ready.user.id;
        });

        phoenix.on(phoenix.gateway.messageCreate, (msg) => {
            if (!selfUserId || msg.author.id === selfUserId) return;

            const isDM = msg.channel_type === 1 || msg.channel_type === 3 || !msg.guild_id;
            const isMentioned =
                Boolean(msg.mention_everyone) ||
                Boolean(msg.mentions?.some((u) => u.id === selfUserId));

            const shouldNotify =
                (settings.store.mentions && isMentioned) || (settings.store.dms && isDM);
            if (!shouldNotify) return;

            void (async () => {
                const channel = await StoreReaders.getChannel(msg.channel_id);
                const authorName = msg.author.global_name || msg.author.username;
                const channelLabel = channel?.name ? `#${channel.name}` : isDM ? "DM" : "Channel";
                await Notifications.showNotification({
                    title: `${authorName} (${channelLabel})`,
                    body: formatContent(msg) || "(attachment or embed)",
                });
            })();
        });
    },
});
