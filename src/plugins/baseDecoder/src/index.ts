import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/clipboard";
import { showToast } from "@utils/discord";
import { decodeBase64Utf8 } from "@utils/misc";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const BASE64_REGEX = /(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{4,}(?:==|=)?(?![A-Za-z0-9+/=])/g;

const settings = definePluginSettings({
    actionMode: {
        description: "Default action when pressing Decode Base64.",
        type: OptionType.SELECT,
        options: [
            { label: "Open viewer sheet", value: "viewer", default: true },
            { label: "Copy decoded text immediately", value: "copy" },
        ],
    },
});

function extractDecodedStrings(content: string): string[] {
    const matches = content.match(BASE64_REGEX);
    if (!matches) return [];
    const decoded: string[] = [];
    for (const candidate of matches) {
        const text = decodeBase64Utf8(candidate);
        if (text !== null && text.trim().length > 0) {
            decoded.push(text);
        }
    }
    return decoded;
}

let actionRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "DecodeBase64",
    description: "Decode Base64 content of any message and copy the decoded content.",
    authors: [EquicordDevs.ThePirateStoner],
    settings,
    start() {
        actionRemover = phoenix.ui.addMessageAction({
            label: "Decode Base64",
            visible(ctx) {
                return extractDecodedStrings(ctx.message?.content ?? "").length > 0;
            },
            async onPress(ctx) {
                const decoded = extractDecodedStrings(ctx.message?.content ?? "");
                if (decoded.length === 0) {
                    showToast("No valid Base64 UTF-8 content found.");
                    return;
                }
                const combined = decoded.join("\n---\n");
                if (settings.store.actionMode === "copy") {
                    copyWithToast(combined, "Decoded Base64 copied to clipboard!");
                    return;
                }
                const choice = await phoenix.ui.showSheet({
                    title: "Decoded Base64 Content",
                    text: combined,
                    monospace: true,
                    options: ["Copy All", "Close"],
                });
                if (choice === 0) {
                    copyWithToast(combined, "Decoded Base64 copied to clipboard!");
                }
            },
        });
    },
    stop() {
        actionRemover?.();
        actionRemover = null;
    },
});
