export function copyToClipboard(text: string): void {
    phoenix.ui.copy(text);
}

export function copyWithToast(text: string, message = "Copied to clipboard!"): void {
    phoenix.ui.copy(text);
    phoenix.ui.toast(message);
}
