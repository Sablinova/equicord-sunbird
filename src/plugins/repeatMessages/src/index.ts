import { sendMessage, showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { EquicordDevs } from "@utils/types";

const log = new Logger("RepeatMessages");

async function repeatMessage(ctx: Phoenix.MessageContext, asReply: boolean): Promise<void> {
    const msg = ctx.message;
    const channelId = msg?.channel_id ?? ctx.channelId;
    if (!msg || !channelId) {
        showToast("Message data is unavailable.");
        return;
    }

    let content = msg.content ?? "";
    const attachmentLines: string[] = [];

    if (Array.isArray(msg.attachments)) {
        for (const a of msg.attachments) {
            attachmentLines.push(` - ${a.filename} (${a.url})`);
        }
    }

    if (Array.isArray(msg.message_snapshots)) {
        for (const snap of msg.message_snapshots) {
            if (Array.isArray(snap.message?.attachments)) {
                for (const a of snap.message.attachments) {
                    attachmentLines.push(` - ${a.filename} (${a.url})`);
                }
            }
        }
    }

    if (attachmentLines.length > 0) {
        content += `\nAttachments:\n${attachmentLines.join("\n")}`;
    }

    const stickerIds = Array.isArray(msg.sticker_items)
        ? msg.sticker_items.map((s) => s.id)
        : undefined;

    if (!content && (!stickerIds || stickerIds.length === 0)) {
        showToast("Nothing to repeat in this message.");
        return;
    }

    try {
        await sendMessage(channelId, {
            content,
            allowed_mentions: { parse: [], replied_user: false },
            ...(asReply
                ? { message_reference: { channel_id: channelId, message_id: msg.id } }
                : {}),
            ...(stickerIds && stickerIds.length > 0 ? { sticker_ids: stickerIds } : {}),
        });
    } catch (err) {
        log.error("Failed to repeat message:", err);
        showToast("Failed to repeat message.");
    }
}

let actionRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "RepeatMessages",
    description: "Adds Repeat and Repeat and Reply actions to messages.",
    authors: [EquicordDevs.Equicord],
    start() {
        actionRemover = phoenix.ui.addMessageAction({
            label: "Repeat",
            children: [
                {
                    label: "Repeat Message",
                    onPress: (ctx) => void repeatMessage(ctx, false),
                },
                {
                    label: "Repeat and Reply",
                    onPress: (ctx) => void repeatMessage(ctx, true),
                },
            ],
        });
    },
    stop() {
        actionRemover?.();
        actionRemover = null;
    },
});
