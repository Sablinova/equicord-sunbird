/**
 * Minimal Equicord/Vencord `MessageEvents` pre-send shim backed by `phoenix.messages.onSend`.
 */
export interface MessageObject {
    content: string;
}

export type MessageSendListener = (
    channelId: string,
    messageObj: MessageObject,
    extra?: Record<string, unknown>
) => void | { cancel?: boolean } | Promise<void | { cancel?: boolean }>;

const listeners = new Set<MessageSendListener>();
let unregister: Phoenix.Remover | null = null;

function ensureInterceptorRegistered(): void {
    if (unregister) return;

    unregister = phoenix.messages.onSend((text, ctx) => {
        const messageObj: MessageObject = { content: text };
        const channelId = ctx.channelId ?? "";

        for (const listener of listeners) {
            const outcome = listener(channelId, messageObj);
            if (outcome && typeof (outcome as Promise<unknown>).then === "function") {
                phoenix.log.warn(
                    "[Shim:MessageEvents] Async pre-send listeners are not supported by synchronous phoenix.messages.onSend."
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

export function addMessagePreSendListener(listener: MessageSendListener): void {
    ensureInterceptorRegistered();
    listeners.add(listener);
}

export function removeMessagePreSendListener(listener: MessageSendListener): void {
    listeners.delete(listener);
    if (listeners.size === 0 && unregister) {
        unregister();
        unregister = null;
    }
}
