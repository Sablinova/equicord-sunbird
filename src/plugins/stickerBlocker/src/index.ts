import { definePluginSettings } from "@api/Settings";
import { showToast } from "@utils/discord";
import definePlugin, { Devs, OptionType } from "@utils/types";

const settings = definePluginSettings({
    blockedStickers: {
        type: OptionType.STRING,
        description: "Comma-separated list of blocked sticker IDs",
        default: "",
    },
    showNotice: {
        type: OptionType.BOOLEAN,
        description: "Replace blocked stickers with a small placeholder text",
        default: true,
    },
});

function parseBlocked(): string[] {
    return settings.store.blockedStickers
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
}

function toggleSticker(id: string, name?: string): void {
    const list = parseBlocked();
    const idx = list.indexOf(id);
    if (idx >= 0) {
        list.splice(idx, 1);
        showToast(`Unblocked sticker ${name ?? id}`);
    } else {
        list.push(id);
        showToast(`Blocked sticker ${name ?? id}`);
    }
    settings.store.blockedStickers = list.join(", ");
}

let actionRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "StickerBlocker",
    description: "Hides specific stickers from incoming messages.",
    authors: [Devs.Ven],
    settings,
    start() {
        phoenix.hook(phoenix.gateway.messageCreate, {
            before(message) {
                const items = message.sticker_items;
                if (!Array.isArray(items) || items.length === 0) return;

                const blocked = new Set(parseBlocked());
                const kept = items.filter((s) => !blocked.has(s.id));
                if (kept.length === items.length) return;

                const removed = items.filter((s) => blocked.has(s.id));
                message.sticker_items = kept;
                if (Array.isArray(message.stickers)) {
                    message.stickers = message.stickers.filter((s) => !blocked.has(s.id));
                }
                if (settings.store.showNotice && !message.content) {
                    message.content = removed
                        .map((s) => `[Blocked Sticker: ${s.name ?? s.id}]`)
                        .join(" ");
                }
                return message;
            },
        });

        actionRemover = phoenix.ui.addMessageAction({
            label: "Toggle Block Sticker",
            visible(ctx) {
                return Boolean(ctx.message?.sticker_items && ctx.message.sticker_items.length > 0);
            },
            onPress(ctx) {
                const first = ctx.message?.sticker_items?.[0];
                if (first) toggleSticker(first.id, first.name);
            },
        });
    },
    stop() {
        actionRemover?.();
        actionRemover = null;
    },
});
