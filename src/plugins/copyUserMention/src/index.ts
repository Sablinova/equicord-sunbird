import { copyWithToast } from "@utils/clipboard";
import definePlugin, { EquicordDevs } from "@utils/types";

let menuRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "CopyUserMention",
    description: "Adds a 'Copy User Mention' button to the user context menu.",
    authors: [EquicordDevs.Cortex, EquicordDevs.castdrian],
    start() {
        menuRemover = phoenix.ui.addMenuAction?.({
            target: "user",
            label: "Copy User Mention",
            onPress(ctx) {
                const userId = ctx.userId ?? ctx.id;
                if (!userId) return;
                copyWithToast(`<@${userId}>`, `Copied <@${userId}>`);
            },
        }) ?? null;
    },
    stop() {
        menuRemover?.();
        menuRemover = null;
    },
});
