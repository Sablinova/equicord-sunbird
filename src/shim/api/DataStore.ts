/**
 * Minimal Equicord/Vencord `DataStore` shim backed by `phoenix.storage`.
 */
export function get<T = unknown>(key: string): Promise<T | undefined> {
    return Promise.resolve(phoenix.storage.get<T>(key));
}

export function set<T = unknown>(key: string, value: T): Promise<void> {
    phoenix.storage.set(key, value);
    return Promise.resolve();
}

export function del(key: string): Promise<void> {
    phoenix.storage.delete(key);
    return Promise.resolve();
}

export function keys(): Promise<string[]> {
    return Promise.resolve(phoenix.storage.keys());
}
