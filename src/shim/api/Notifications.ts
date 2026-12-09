export interface NotificationData {
    title: string;
    body?: string;
    icon?: string;
    onClick?: () => void;
}

/**
 * Equicord `@api/Notifications` shim backed by `phoenix.ui.notify`.
 */
export function showNotification(data: NotificationData): Promise<() => void> {
    const dismiss = phoenix.ui.notify({
        title: data.title,
        body: data.body,
        image: data.icon,
        onPress: data.onClick,
    });
    return Promise.resolve(dismiss);
}

export const Notifications = {
    showNotification,
};
