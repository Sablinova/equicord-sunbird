import { Notifications } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import { showToast } from "@utils/discord";
import definePlugin, { Devs, OptionType } from "@utils/types";
import { StoreReaders } from "@webpack/common";

const SILENT_PING_FLAG = 1 << 12;

const settings = definePluginSettings({
    guilds: {
        type: OptionType.STRING,
        description: "Comma-separated Guild IDs to bypass status",
        default: "",
    },
    channels: {
        type: OptionType.STRING,
        description: "Comma-separated Channel IDs to bypass status",
        default: "",
    },
    users: {
        type: OptionType.STRING,
        description: "Comma-separated User IDs to bypass status (DMs or mentions)",
        default: "",
    },
    allowOutsideOfDms: {
        type: OptionType.BOOLEAN,
        description: "Notify for chosen users when they ping you outside DMs",
        default: false,
    },
    respectSilentPings: {
        type: OptionType.BOOLEAN,
        description: "Respect @silent pings",
        default: true,
    },
    statusToUse: {
        type: OptionType.SELECT,
        description: "Only trigger bypass when your current status matches",
        options: [
            { label: "Do Not Disturb", value: "dnd", default: true },
            { label: "Online", value: "online" },
            { label: "Idle", value: "idle" },
            { label: "Invisible", value: "invisible" },
            { label: "Any status", value: "any" },
        ],
    },
});

function parseIdList(csv: string): string[] {
    return csv
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

function toggleId(key: "guilds" | "channels" | "users", id: string, label: string): void {
    const list = parseIdList(settings.store[key]);
    const idx = list.indexOf(id);
    if (idx >= 0) {
        list.splice(idx, 1);
        showToast(`Removed ${label} from Status Bypass.`);
    } else {
        list.push(id);
        showToast(`Added ${label} to Status Bypass.`);
    }
    settings.store[key] = list.join(", ");
}

let currentUserId: string | null = null;
let currentStatus = "dnd";

void phoenix.discord
    .me()
    .then((u) => {
        if (u?.id) currentUserId = u.id;
    })
    .catch(() => {});

const removers: Phoenix.Remover[] = [];

export default definePlugin({
    name: "BypassStatus",
    description: "Receive notifications from whitelisted users, channels, or servers even in Do Not Disturb.",
    authors: [Devs.Inbestigator],
    settings,
    start() {
        phoenix.on(phoenix.gateway.ready, (ready) => {
            currentUserId = ready.user.id;
        });

        if (typeof phoenix.gateway.onSend === "function") {
            removers.push(
                phoenix.gateway.onSend(3, (payload) => {
                    if (typeof (payload as any)?.status === "string") {
                        currentStatus = (payload as any).status;
                    }
                })
            );
        }

        phoenix.on(phoenix.gateway.messageCreate, (msg) => {
            if (!currentUserId || msg.author.id === currentUserId || !msg.content) return;
            if (settings.store.respectSilentPings && (msg.flags & SILENT_PING_FLAG) !== 0) return;
            if (settings.store.statusToUse !== "any" && currentStatus !== settings.store.statusToUse) {
                return;
            }

            const guilds = parseIdList(settings.store.guilds);
            const channels = parseIdList(settings.store.channels);
            const users = parseIdList(settings.store.users);

            const isMentioned =
                Boolean(msg.mention_everyone) ||
                Boolean(msg.mentions?.some((u) => u.id === currentUserId));
            const isDM = msg.channel_type === 1 || msg.channel_type === 3 || !msg.guild_id;

            const matchesSource =
                ((Boolean(msg.guild_id) && guilds.includes(msg.guild_id!)) ||
                    channels.includes(msg.channel_id)) &&
                isMentioned;
            const matchesUser =
                users.includes(msg.author.id) &&
                (isDM || (settings.store.allowOutsideOfDms && isMentioned));

            if (!matchesSource && !matchesUser) return;

            void (async () => {
                const channel = await StoreReaders.getChannel(msg.channel_id);
                const sender = msg.author.global_name || msg.author.username;
                const where = channel?.name ? `#${channel.name}` : "DM";
                await Notifications.showNotification({
                    title: `${sender} (${where})`,
                    body: msg.content.slice(0, 180),
                });
            })();
        });

        for (const [target, key, title] of [
            ["guild", "guilds", "Server"],
            ["channel", "channels", "Channel"],
            ["user", "users", "User"],
        ] as const) {
            const remover = phoenix.ui.addMenuAction?.({
                target,
                label: "Toggle Status Bypass",
                visible(ctx) {
                    if (target === "user" && (ctx.userId ?? ctx.id) === currentUserId) return false;
                    return true;
                },
                onPress(ctx) {
                    const id =
                        target === "guild"
                            ? ctx.guildId ?? ctx.id
                            : target === "channel"
                              ? ctx.channelId ?? ctx.id
                              : ctx.userId ?? ctx.id;
                    if (id) toggleId(key, id, title);
                },
            });
            if (remover) removers.push(remover);
        }
    },
    stop() {
        for (const r of removers.splice(0)) r();
    },
});
