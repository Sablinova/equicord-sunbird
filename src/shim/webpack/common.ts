import { copyToClipboard } from "../utils/clipboard";
import { showToast } from "../utils/discord";

const pad = (id: string) => id.padStart(20, "0");

function buildUrl(url: string, query?: Record<string, string | number | boolean | undefined>): string {
    if (!query) return url;
    const pairs = Object.entries(query)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    if (pairs.length === 0) return url;
    return `${url}${url.includes("?") ? "&" : "?"}${pairs.join("&")}`;
}

async function callDiscord(
    method: "get" | "post" | "put" | "patch" | "delete",
    opts: {
        url: string;
        query?: Record<string, string | number | boolean | undefined>;
        body?: string | object;
    }
): Promise<{ status: number; ok: boolean; body: any }> {
    const fullPath = buildUrl(opts.url, opts.query);
    const res =
        method === "get" || method === "delete"
            ? await phoenix.discord[method](fullPath)
            : await phoenix.discord[method](fullPath, opts.body);

    let parsed: any = null;
    try {
        parsed = res.json();
    } catch {
        parsed = res.text();
    }
    if (!res.ok) {
        throw new Error(`HTTP ${res.status} on ${method.toUpperCase()} ${fullPath}`);
    }
    return { status: res.status, ok: res.ok, body: parsed };
}

export const RestAPI = {
    get: (opts: { url: string; query?: Record<string, string | number | boolean | undefined> }) =>
        callDiscord("get", opts),
    post: (opts: { url: string; body?: string | object; query?: Record<string, string | number | boolean | undefined> }) =>
        callDiscord("post", opts),
    put: (opts: { url: string; body?: string | object; query?: Record<string, string | number | boolean | undefined> }) =>
        callDiscord("put", opts),
    patch: (opts: { url: string; body?: string | object; query?: Record<string, string | number | boolean | undefined> }) =>
        callDiscord("patch", opts),
    del: (opts: { url: string; query?: Record<string, string | number | boolean | undefined> }) =>
        callDiscord("delete", opts),
};

async function readJsonFromStore<T>(table: string, key: string): Promise<T | null> {
    if (typeof phoenix.stores?.sql !== "function") return null;
    try {
        const rows = await phoenix.stores.sql<{ v: string }>(
            `SELECT CAST(v AS TEXT) AS v FROM ${table} WHERE k = ? LIMIT 1`,
            key
        );
        if (!rows[0]?.v) return null;
        return JSON.parse(rows[0].v) as T;
    } catch {
        return null;
    }
}

export const StoreReaders = {
    getUser: (userId: string) => readJsonFromStore<Phoenix.User>("users", pad(userId)),
    getChannel: (channelId: string) => readJsonFromStore<Phoenix.Channel>("channels", pad(channelId)),
    getGuild: (guildId: string) => readJsonFromStore<Phoenix.GatewayGuild & { name?: string }>("guilds", pad(guildId)),
    getMember: (guildId: string, userId: string) =>
        readJsonFromStore<Phoenix.GuildMember>("members", `${pad(guildId)}:${pad(userId)}`),
    getGuildMemberIds: async (guildId: string): Promise<string[]> => {
        if (typeof phoenix.stores?.sql !== "function") return [];
        try {
            const rows = await phoenix.stores.sql<{ user: string }>(
                "SELECT substr(k, 22) AS user FROM members WHERE k LIKE ? LIMIT 500",
                `${pad(guildId)}:%`
            );
            return rows.map((r) => r.user.replace(/^0+/, "")).filter(Boolean);
        } catch {
            return [];
        }
    },
};

export const Clipboard = {
    copy: copyToClipboard,
};

export { showToast };
