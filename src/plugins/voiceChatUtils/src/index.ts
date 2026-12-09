import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/clipboard";
import { showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin, { EquicordDevs, makeRange, OptionType } from "@utils/types";
import { RestAPI, StoreReaders } from "@webpack/common";

const log = new Logger("VoiceChatUtils");

const settings = definePluginSettings({
    waitAfter: {
        type: OptionType.SLIDER,
        description: "Amount of API actions to perform before waiting (to avoid rate limits)",
        default: 5,
        markers: makeRange(1, 20, 1),
    },
    waitSeconds: {
        type: OptionType.SLIDER,
        description: "Seconds to wait between rate-limit batches",
        default: 2,
        markers: makeRange(1, 10, 0.5),
    },
});

const voiceUsersByChannel = new Map<string, Set<string>>();
const userVoiceChannel = new Map<string, string>();

function trackVoiceState(state: { user_id?: string; channel_id?: string | null }): void {
    const userId = state.user_id;
    if (!userId) return;

    const prevChannel = userVoiceChannel.get(userId);
    if (prevChannel) {
        const set = voiceUsersByChannel.get(prevChannel);
        set?.delete(userId);
        if (set && set.size === 0) voiceUsersByChannel.delete(prevChannel);
    }

    if (state.channel_id) {
        userVoiceChannel.set(userId, state.channel_id);
        let set = voiceUsersByChannel.get(state.channel_id);
        if (!set) {
            set = new Set();
            voiceUsersByChannel.set(state.channel_id, set);
        }
        set.add(userId);
    } else {
        userVoiceChannel.delete(userId);
    }
}

let selfUserId: string | null = null;
void phoenix.discord
    .me()
    .then((u) => {
        if (u?.id) selfUserId = u.id;
    })
    .catch(() => {});

async function patchVoiceMembers(
    guildId: string,
    channelId: string,
    body: Record<string, unknown>
): Promise<void> {
    const users = Array.from(voiceUsersByChannel.get(channelId) ?? []).filter(
        (id) => id !== selfUserId
    );
    if (users.length === 0) {
        showToast("No other cached users in this voice channel.");
        return;
    }

    const batchSize = Math.max(1, Math.floor(settings.store.waitAfter));
    const waitMs = Math.max(0, settings.store.waitSeconds * 1000);
    let updated = 0;

    for (let i = 0; i < users.length; i++) {
        try {
            await RestAPI.patch({
                url: `/guilds/${guildId}/members/${users[i]}`,
                body,
            });
            updated++;
        } catch (err) {
            log.error(`Failed to patch user ${users[i]}:`, err);
        }
        if ((i + 1) % batchSize === 0 && i < users.length - 1 && waitMs > 0) {
            await sleep(waitMs);
        }
    }

    showToast(`VoiceTools applied to ${updated}/${users.length} users.`);
}

let menuRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "VoiceChatUtils",
    description: "Adds Voice Tools actions (mute, deafen, disconnect, copy mentions) to voice channels.",
    authors: [EquicordDevs.D3SOX, EquicordDevs.Ven],
    settings,
    start() {
        phoenix.on(phoenix.gateway.ready, (ready) => {
            selfUserId = ready.user.id;
        });

        phoenix.on(phoenix.gateway.guildCreate, (guild: any) => {
            if (Array.isArray(guild?.voice_states)) {
                for (const vs of guild.voice_states) trackVoiceState(vs);
            }
        });

        const voiceSig = phoenix.gateway.voiceStateUpdate;
        if (voiceSig) {
            phoenix.on(voiceSig, (vs: any) => trackVoiceState(vs));
        }

        menuRemover = phoenix.ui.addMenuAction?.({
            target: "channel",
            label: "Voice Tools",
            async visible(ctx) {
                const channelId = ctx.channelId ?? ctx.id;
                const channel = await StoreReaders.getChannel(channelId);
                if (!channel || (channel.type !== 2 && channel.type !== 13)) return false;
                return (voiceUsersByChannel.get(channelId)?.size ?? 0) > 0;
            },
            children: [
                {
                    label: "Copy Voice Mentions",
                    onPress(ctx) {
                        const channelId = ctx.channelId ?? ctx.id;
                        const mentions = Array.from(voiceUsersByChannel.get(channelId) ?? [])
                            .filter((id) => id !== selfUserId)
                            .map((id) => `<@${id}>`);
                        if (mentions.length === 0) {
                            showToast("No other users in this voice channel.");
                            return;
                        }
                        copyWithToast(mentions.join(" "), "Copied voice channel mentions!");
                    },
                },
                {
                    label: "Disconnect All",
                    danger: true,
                    onPress(ctx) {
                        if (!ctx.guildId) return;
                        void patchVoiceMembers(ctx.guildId, ctx.channelId ?? ctx.id, {
                            channel_id: null,
                        });
                    },
                },
                {
                    label: "Mute All",
                    onPress(ctx) {
                        if (!ctx.guildId) return;
                        void patchVoiceMembers(ctx.guildId, ctx.channelId ?? ctx.id, {
                            mute: true,
                        });
                    },
                },
                {
                    label: "Unmute All",
                    onPress(ctx) {
                        if (!ctx.guildId) return;
                        void patchVoiceMembers(ctx.guildId, ctx.channelId ?? ctx.id, {
                            mute: false,
                        });
                    },
                },
                {
                    label: "Deafen All",
                    onPress(ctx) {
                        if (!ctx.guildId) return;
                        void patchVoiceMembers(ctx.guildId, ctx.channelId ?? ctx.id, {
                            deaf: true,
                        });
                    },
                },
                {
                    label: "Undeafen All",
                    onPress(ctx) {
                        if (!ctx.guildId) return;
                        void patchVoiceMembers(ctx.guildId, ctx.channelId ?? ctx.id, {
                            deaf: false,
                        });
                    },
                },
            ],
        }) ?? null;
    },
    stop() {
        menuRemover?.();
        menuRemover = null;
    },
});
