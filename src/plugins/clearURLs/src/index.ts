import { addMessagePreSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings, OptionType } from "@api/Settings";
import definePlugin from "@utils/types";

const DEFAULT_TRACKING_PARAMS = [
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content",
    "utm_id",
    "fbclid",
    "gclid",
    "dclid",
    "msclkid",
    "mc_cid",
    "mc_eid",
    "igshid",
    "si",
    "ref_src",
    "ref_url",
];

const settings = definePluginSettings({
    extraParams: {
        type: OptionType.STRING,
        description: "Additional comma-separated query parameter names to strip",
        default: "",
    },
});

const URL_REGEX = /https?:\/\/[^\s<>()]+/gi;

function stripTrackingParams(rawUrl: string, blocked: Set<string>): string {
    const hashIdx = rawUrl.indexOf("#");
    const baseAndQuery = hashIdx >= 0 ? rawUrl.slice(0, hashIdx) : rawUrl;
    const hash = hashIdx >= 0 ? rawUrl.slice(hashIdx) : "";

    const qIdx = baseAndQuery.indexOf("?");
    if (qIdx < 0) return rawUrl;

    const base = baseAndQuery.slice(0, qIdx);
    const query = baseAndQuery.slice(qIdx + 1);
    if (!query) return base + hash;

    const kept = query.split("&").filter((pair) => {
        if (!pair) return false;
        const eqIdx = pair.indexOf("=");
        const rawKey = eqIdx >= 0 ? pair.slice(0, eqIdx) : pair;
        let key = rawKey.toLowerCase();
        try {
            key = decodeURIComponent(rawKey).toLowerCase();
        } catch {
            // Keep raw lowercase key if malformed percent-encoding.
        }
        return !blocked.has(key);
    });

    return kept.length > 0 ? `${base}?${kept.join("&")}${hash}` : `${base}${hash}`;
}

function getBlockedParams(): Set<string> {
    const blocked = new Set(DEFAULT_TRACKING_PARAMS);
    const extra = settings.store.extraParams
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
    for (const item of extra) blocked.add(item);
    return blocked;
}

const onPreSend = (_channelId: string, msg: { content: string }) => {
    const blocked = getBlockedParams();
    msg.content = msg.content.replace(URL_REGEX, (url) => stripTrackingParams(url, blocked));
};

export default definePlugin({
    name: "ClearURLs",
    description: "Removes tracking parameters from links before sending",
    authors: [{ name: "Equicord-Sunbird", id: "0" }],
    settings,
    start() {
        addMessagePreSendListener(onPreSend);
    },
    stop() {
        removeMessagePreSendListener(onPreSend);
    },
});
