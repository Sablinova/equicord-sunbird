import { copyWithToast } from "./clipboard";

export { copyWithToast };

export function showToast(opts: { text: string } | string): void {
    phoenix.ui.toast(typeof opts === "string" ? opts : opts.text);
}

/**
 * Posts a Discord message via `phoenix.discord.post` (requires `discord` permission).
 */
export async function sendMessage(
    channelId: string,
    payload: { content: string; [key: string]: unknown },
    _wait?: boolean,
    extra?: Record<string, unknown>
): Promise<unknown> {
    const body = extra ? { ...payload, ...extra } : payload;
    const res = await phoenix.discord.post(`/channels/${channelId}/messages`, body);
    if (!res.ok) {
        throw new Error(`Discord POST /channels/${channelId}/messages failed (${res.status})`);
    }
    try {
        return res.json();
    } catch {
        return null;
    }
}
