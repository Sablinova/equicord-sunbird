import { ApplicationCommandInputType, sendBotMessage } from "@api/Commands";
import definePlugin, { Devs } from "@utils/types";
import { RestAPI } from "@webpack/common";

interface FriendInvite {
    code: string;
    expires_at: string;
    max_uses: number;
    uses: number;
}

export default definePlugin({
    name: "FriendInvites",
    description: "Create and manage friend invite links (/create-friend-invite, /view-friend-invites, /revoke-friend-invites).",
    authors: [Devs.afn, Devs.Dziurwa],
    commands: [
        {
            name: "create-friend-invite",
            description: "Generates a friend invite link.",
            inputType: ApplicationCommandInputType.BOT,
            async execute(_args, ctx) {
                const res = await RestAPI.post({ url: "/users/@me/invites", body: {} });
                const invite = res.body as FriendInvite;
                const expires = Math.round(new Date(invite.expires_at).getTime() / 1000);
                sendBotMessage(ctx.channel.id, {
                    content: `discord.gg/${invite.code} · Expires: <t:${expires}:R> · Max uses: \`${invite.max_uses}\``,
                });
            },
        },
        {
            name: "view-friend-invites",
            description: "View a list of all generated friend invites.",
            inputType: ApplicationCommandInputType.BOT,
            async execute(_args, ctx) {
                const res = await RestAPI.get({ url: "/users/@me/invites" });
                const invites = (Array.isArray(res.body) ? res.body : []) as FriendInvite[];
                const lines = invites.map((i) => {
                    const expires = Math.round(new Date(i.expires_at).getTime() / 1000);
                    return `_discord.gg/${i.code}_ · Expires: <t:${expires}:R> · Times used: \`${i.uses}/${i.max_uses}\``;
                });
                sendBotMessage(ctx.channel.id, {
                    content: lines.join("\n") || "You have no active friend invites!",
                });
            },
        },
        {
            name: "revoke-friend-invites",
            description: "Revokes all generated friend invites.",
            inputType: ApplicationCommandInputType.BOT,
            async execute(_args, ctx) {
                await RestAPI.del({ url: "/users/@me/invites" });
                sendBotMessage(ctx.channel.id, {
                    content: "All friend invites have been revoked.",
                });
            },
        },
    ],
});
