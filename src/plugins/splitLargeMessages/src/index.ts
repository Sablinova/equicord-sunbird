import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/clipboard";
import { sendMessage, showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin, { EquicordDevs, makeRange, OptionType } from "@utils/types";
import { StoreReaders } from "@webpack/common";

type SplitMode = "characters" | "spaces" | "newlines";

const MESSAGE_LIMIT = 2000;
const NITRO_MESSAGE_LIMIT = 4000;
const SLOWMODE_BUFFER_MS = 250;
const log = new Logger("SplitLargeMessages");

const settings = definePluginSettings({
    sendDelay: {
        type: OptionType.SLIDER,
        description: "Minimum delay between each chunk in seconds.",
        markers: makeRange(0.5, 10, 0.5),
        default: 1,
    },
    splitMode: {
        type: OptionType.SELECT,
        description: "Prefer this boundary when splitting a message.",
        options: [
            { value: "newlines", label: "Newlines", default: true },
            { value: "spaces", label: "Spaces" },
            { value: "characters", label: "Strict character limit" },
        ],
    },
    splitInSlowmode: {
        type: OptionType.BOOLEAN,
        description: "Allow splitting in slowmode when its delay is within slowmodeMax.",
        default: false,
    },
    slowmodeMax: {
        type: OptionType.SLIDER,
        description: "Maximum slowmode duration (seconds) allowed when splitting.",
        markers: makeRange(1, 30, 1),
        default: 5,
    },
});

function findSplitIndex(content: string, limit: number, mode: SplitMode): number {
    if (mode === "characters") return limit;
    const boundary = mode === "newlines" ? "\n" : " ";
    const preferred = content.lastIndexOf(boundary, limit - 1);
    if (preferred > 0) return preferred + boundary.length;
    if (mode === "newlines") {
        const space = content.lastIndexOf(" ", limit - 1);
        if (space > 0) return space + 1;
    }
    return limit;
}

function splitMessage(content: string, limit: number, mode: SplitMode): string[] {
    if (limit < 1) return [];
    const chunks: string[] = [];
    let remaining = content;
    while (remaining.length > limit) {
        const idx = findSplitIndex(remaining, limit, mode);
        chunks.push(remaining.slice(0, idx));
        remaining = remaining.slice(idx);
    }
    if (remaining) chunks.push(remaining);
    return chunks;
}

let isNitro = false;
void phoenix.discord
    .me()
    .then((u) => {
        if (u && (u as any).premium_type === 2) isNitro = true;
    })
    .catch(() => {});

async function sendChunkSequence(channelId: string, chunks: string[]): Promise<void> {
    const channel = await StoreReaders.getChannel(channelId);
    const rateLimit = (channel as any)?.rate_limit_per_user ?? 0;

    if (rateLimit > 0 && (!settings.store.splitInSlowmode || rateLimit > settings.store.slowmodeMax)) {
        copyWithToast(chunks.join(""), "Cannot split in slowmode; full text copied.");
        return;
    }

    const delayMs = Math.max(settings.store.sendDelay * 1000, rateLimit * 1000 + SLOWMODE_BUFFER_MS);
    let sent = 0;

    try {
        for (let i = 0; i < chunks.length; i++) {
            await sendMessage(channelId, { content: chunks[i] });
            sent++;
            if (i < chunks.length - 1) await sleep(delayMs);
        }
    } catch (err) {
        log.error(`Failed after sending ${sent}/${chunks.length} chunks:`, err);
        const remaining = chunks.slice(sent).join("");
        if (remaining) copyWithToast(remaining, `Sent ${sent}/${chunks.length}; remainder copied.`);
        else showToast(`Only ${sent}/${chunks.length} message parts were sent.`);
    }
}

let sendRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "SplitLargeMessages",
    description: "Splits oversized messages into Discord-sized chunks before sending.",
    authors: [EquicordDevs.Reycko, EquicordDevs.justjxke],
    settings,
    start() {
        sendRemover = phoenix.messages.onSend((text, ctx) => {
            const limit = isNitro ? NITRO_MESSAGE_LIMIT : MESSAGE_LIMIT;
            if (text.length <= limit || !ctx.channelId) return;

            const mode = (String(settings.store.splitMode) as SplitMode) || "newlines";
            const chunks = splitMessage(text, limit, mode);
            void sendChunkSequence(ctx.channelId, chunks);
            return false;
        });
    },
    stop() {
        sendRemover?.();
        sendRemover = null;
    },
});
