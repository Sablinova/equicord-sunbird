import { Logger } from "@utils/Logger";
import definePlugin, { EquicordDevs } from "@utils/types";
import { RestAPI, StoreReaders } from "@webpack/common";

const log = new Logger("AtSomeone");

const cachedChannelMembers = new Map<string, string[]>();
const cachedGuildMembers = new Map<string, string[]>();

async function warmChannelCache(channelId: string): Promise<void> {
    if (!channelId) return;
    const channel = await StoreReaders.getChannel(channelId);
    if (!channel) return;

    if (channel.guild_id) {
        let members = await StoreReaders.getGuildMemberIds(channel.guild_id);
        if (members.length === 0) {
            try {
                const res = await RestAPI.get({
                    url: `/guilds/${channel.guild_id}/members`,
                    query: { limit: 200 },
                });
                if (Array.isArray(res.body)) {
                    members = res.body
                        .map((m: any) => m?.user?.id)
                        .filter((id: unknown): id is string => typeof id === "string");
                }
            } catch (err) {
                log.debug("Guild member fallback fetch failed:", err);
            }
        }
        if (members.length > 0) cachedGuildMembers.set(channel.guild_id, members);
    } else if (Array.isArray(channel.recipients) && channel.recipients.length > 0) {
        cachedChannelMembers.set(
            channelId,
            channel.recipients.map((u) => u.id).filter(Boolean)
        );
    }
}

function pickRandomUser(channelId: string): string | null {
    const dmPool = cachedChannelMembers.get(channelId);
    if (dmPool && dmPool.length > 0) {
        return dmPool[Math.floor(Math.random() * dmPool.length)];
    }

    // Check any cached guild pool from recent messages if channel isn't DM
    const lastGuildId = channelToGuild.get(channelId);
    const guildPool = lastGuildId ? cachedGuildMembers.get(lastGuildId) : undefined;
    if (guildPool && guildPool.length > 0) {
        return guildPool[Math.floor(Math.random() * guildPool.length)];
    }

    return null;
}

const channelToGuild = new Map<string, string>();
let sendHookRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "AtSomeone",
    description: "Replaces @someone with a random server member or DM participant",
    authors: [EquicordDevs.Joona],
    start() {
        phoenix.on(phoenix.gateway.messageCreate, (msg) => {
            if (msg.guild_id) {
                channelToGuild.set(msg.channel_id, msg.guild_id);
                const list = cachedGuildMembers.get(msg.guild_id) ?? [];
                if (!list.includes(msg.author.id)) {
                    if (list.length < 500) list.push(msg.author.id);
                    cachedGuildMembers.set(msg.guild_id, list);
                }
            } else {
                const dmList = cachedChannelMembers.get(msg.channel_id) ?? [];
                if (!dmList.includes(msg.author.id)) {
                    dmList.push(msg.author.id);
                    cachedChannelMembers.set(msg.channel_id, dmList);
                }
            }
        });

        sendHookRemover = phoenix.messages.onSend((text, ctx) => {
            if (!text.includes("@someone")) return;
            const channelId = ctx.channelId ?? "";
            if (!pickRandomUser(channelId)) {
                void warmChannelCache(channelId);
                phoenix.ui.toast("AtSomeone: warming member cache, send again in a moment");
                return;
            }
            return text.replace(/@someone/g, () => {
                const picked = pickRandomUser(channelId);
                return picked ? `<@${picked}>` : "@someone";
            });
        });
    },
    stop() {
        sendHookRemover?.();
        sendHookRemover = null;
    },
});
