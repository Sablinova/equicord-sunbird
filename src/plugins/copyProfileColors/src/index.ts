import { copyWithToast } from "@utils/clipboard";
import { showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import definePlugin, { EquicordDevs } from "@utils/types";
import { RestAPI } from "@webpack/common";

const log = new Logger("CopyProfileColors");

interface ProfileResponse {
    user_profile?: { theme_colors?: number[] };
    guild_member_profile?: { theme_colors?: number[] };
}

async function copyColors(userId: string, guildId?: string): Promise<void> {
    try {
        const res = await RestAPI.get({
            url: `/users/${userId}/profile`,
            query: guildId ? { guild_id: guildId, with_mutual_guilds: false } : undefined,
        });
        const data = res.body as ProfileResponse;
        const colors = data?.guild_member_profile?.theme_colors ?? data?.user_profile?.theme_colors;
        if (!colors || colors.length < 2) {
            showToast("No profile colors found!");
            return;
        }
        const primary = colors[0].toString(16).padStart(6, "0");
        const secondary = colors[1].toString(16).padStart(6, "0");
        copyWithToast(
            `Primary-color #${primary}, Secondary-Color #${secondary}`,
            "Profile colors copied to clipboard!"
        );
    } catch (err) {
        log.error("Failed to fetch profile colors:", err);
        showToast("Error copying profile colors!");
    }
}

let menuRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "CopyProfileColors",
    description: "Copies a user's profile gradient colors to clipboard from the user context menu.",
    authors: [EquicordDevs.Crxa, EquicordDevs.Cortex, EquicordDevs.Gir0fa],
    start() {
        menuRemover = phoenix.ui.addMenuAction?.({
            target: "user",
            label: "Copy Profile Colors",
            onPress(ctx) {
                const userId = ctx.userId ?? ctx.id;
                if (!userId) return;
                void copyColors(userId, ctx.guildId);
            },
        }) ?? null;
    },
    stop() {
        menuRemover?.();
        menuRemover = null;
    },
});
