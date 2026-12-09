import { copyWithToast } from "@utils/clipboard";
import definePlugin, { Devs } from "@utils/types";

const LINK_HOST_REGEX = /(https?:\/\/)(?:canary\.|ptb\.)(discord(?:app)?\.com\/channels\/)/gi;

function normalizeLinks(text: string): string {
    return text.replace(LINK_HOST_REGEX, "$1$2");
}

let actionRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "NormalizeMessageLinks",
    description: "Strips canary. and ptb. from Discord message links when sending and provides a Copy Normalized Link action",
    authors: [Devs.bb010g],
    onBeforeMessageSend(_cid, msg) {
        msg.content = normalizeLinks(msg.content);
    },
    onBeforeMessageEdit(_cid, _mid, msg) {
        msg.content = normalizeLinks(msg.content);
    },
    start() {
        actionRemover = phoenix.ui.addMessageAction({
            label: "Copy Normalized Link",
            onPress(ctx) {
                const guild = ctx.message?.guild_id ?? "@me";
                const channelId = ctx.message?.channel_id ?? ctx.channelId;
                if (!channelId || !ctx.messageId) return;
                copyWithToast(
                    `https://discord.com/channels/${guild}/${channelId}/${ctx.messageId}`,
                    "Copied normalized message link"
                );
            },
        });
    },
    stop() {
        actionRemover?.();
        actionRemover = null;
    },
});
