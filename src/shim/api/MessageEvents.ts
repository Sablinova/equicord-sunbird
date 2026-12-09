/**
 * Equicord/Vencord `MessageEvents` shim backed by `phoenix.messages.onSend`
 * and `phoenix.discord.onRequest` (for message edit interception).
 */
export interface MessageObject {
    content: string;
}

export type MessageSendListener = (
    channelId: string,
    messageObj: MessageObject,
    extra?: Record<string, unknown>
) => void | { cancel?: boolean } | Promise<void | { cancel?: boolean }>;

export type MessageEditListener = (
    channelId: string,
    messageId: string,
    messageObj: MessageObject
) => void | { cancel?: boolean };

const sendListeners = new Set<MessageSendListener>();
const editListeners = new Set<MessageEditListener>();
let unregisterSend: Phoenix.Remover | null = null;
let unregisterEdit: Phoenix.Remover | null = null;

function ensureSendRegistered(): void {
    if (unregisterSend) return;

    unregisterSend = phoenix.messages.onSend((text, ctx) => {
        const messageObj: MessageObject = { content: text };
        const channelId = ctx.channelId ?? "";

        for (const listener of sendListeners) {
            const outcome = listener(channelId, messageObj);
            if (outcome && typeof (outcome as Promise<unknown>).then === "function") {
                phoenix.log.warn(
                    "[Shim:MessageEvents] Async pre-send listeners cannot block synchronous phoenix.messages.onSend."
                );
                continue;
            }
            if (outcome && typeof outcome === "object" && "cancel" in outcome && outcome.cancel) {
                return false;
            }
        }

        return messageObj.content;
    });
}

function ensureEditRegistered(): void {
    if (unregisterEdit) return;
    if (typeof phoenix.discord?.onRequest !== "function") {
        phoenix.log.warn(
            "[Shim:MessageEvents] addMessagePreEditListener requires 'discord' permission."
        );
        return;
    }

    unregisterEdit = phoenix.discord.onRequest(
        { method: "PATCH", pathPrefix: "/channels/", pathIncludes: "/messages/" },
        (req) => {
            if (editListeners.size === 0) return;
            const match = /^\/channels\/([^/]+)\/messages\/([^/?]+)/.exec(req.path);
            if (!match) return;
            const body = req.json<{ content?: string } & Record<string, unknown>>();
            if (!body || typeof body.content !== "string") return;

            const messageObj: MessageObject = { content: body.content };
            for (const listener of editListeners) {
                const outcome = listener(match[1], match[2], messageObj);
                if (outcome && typeof outcome === "object" && "cancel" in outcome && outcome.cancel) {
                    return false;
                }
            }

            if (messageObj.content !== body.content) {
                return { body: { ...body, content: messageObj.content } };
            }
        }
    );
}

export function addMessagePreSendListener(listener: MessageSendListener): MessageSendListener {
    ensureSendRegistered();
    sendListeners.add(listener);
    return listener;
}

export function removeMessagePreSendListener(listener: MessageSendListener): void {
    sendListeners.delete(listener);
    if (sendListeners.size === 0 && unregisterSend) {
        unregisterSend();
        unregisterSend = null;
    }
}

export function addMessagePreEditListener(listener: MessageEditListener): MessageEditListener {
    ensureEditRegistered();
    editListeners.add(listener);
    return listener;
}

export function removeMessagePreEditListener(listener: MessageEditListener): void {
    editListeners.delete(listener);
    if (editListeners.size === 0 && unregisterEdit) {
        unregisterEdit();
        unregisterEdit = null;
    }
}
