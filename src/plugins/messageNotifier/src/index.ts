import { Notifications } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";
import { StoreReaders } from "@webpack/common";

const settings = definePluginSettings({
    users: {
        type: OptionType.STRING,
        description: "Comma-separated list of user IDs to get message notifications for",
        default: "",
    },
});

let openChannelId: string | null = null;

export default definePlugin({
    name: "MessageNotifier",
    description: "Get notifications when chosen users send a message.",
    authors: [EquicordDevs.cassie, EquicordDevs.mochienya],
    settings,
    start() {
        // Track currently open channel via message send context if available
        phoenix.on(phoenix.gateway.messageCreate, (msg) => {
            const watched = settings.store.users
                .split(",")
                .map((id) => id.trim())
                .filter(Boolean);
            if (!watched.includes(msg.author.id)) return;
            if (openChannelId && openChannelId === msg.channel_id) return;

            void (async () => {
                const guild = msg.guild_id ? await StoreReaders.getGuild(msg.guild_id) : null;
                const channel = await StoreReaders.getChannel(msg.channel_id);
                const username = msg.author.global_name || msg.author.username;
                const location = guild
                    ? `${guild.name ?? "Server"} #${channel?.name ?? msg.channel_id}`
                    : channel?.name ?? "Direct Messages";

                await Notifications.showNotification({
                    title: `${username} sent a message`,
                    body: msg.content ? `${location}: ${msg.content.slice(0, 140)}` : location,
                });
            })();
        });
    },
});
