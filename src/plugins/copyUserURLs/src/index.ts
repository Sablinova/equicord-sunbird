import { copyWithToast } from "@utils/clipboard";
import definePlugin, { Devs } from "@utils/types";

let menuRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "CopyUserURLs",
    description: "Adds a 'Copy User URL' option to the user context menu.",
    authors: [Devs.castdrian],
    start() {
        menuRemover = phoenix.ui.addMenuAction?.({
            target: "user",
            label: "Copy User URL",
            onPress(ctx) {
                const userId = ctx.userId ?? ctx.id;
                if (!userId) return;
                copyWithToast(`<https://discord.com/users/${userId}>`, "Copied User URL");
            },
        }) ?? null;
    },
    stop() {
        menuRemover?.();
        menuRemover = null;
    },
});
