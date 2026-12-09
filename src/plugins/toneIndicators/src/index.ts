import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const DEFAULT_INDICATORS: Record<string, string> = {
    j: "Joking",
    hj: "Half Joking",
    s: "Sarcastic",
    sarc: "Sarcastic",
    gen: "Genuine",
    g: "Genuine",
    genq: "Genuine Question",
    gq: "Genuine Question",
    srs: "Serious",
    nsrs: "Non-Serious",
    pos: "Positive Connotation",
    pc: "Positive Connotation",
    neu: "Neutral Connotation",
    neg: "Negative Connotation",
    nc: "Negative Connotation",
    p: "Platonic",
    r: "Romantic",
    a: "Alterous",
    c: "Copypasta",
    l: "Lyrics",
    ly: "Lyrics",
    lh: "Light-Hearted",
    nm: "Not Mad",
    lu: "A Little Upset",
    nbh: "Not Directed At Anybody Here",
    nay: "Not Directed At You",
    ay: "Directed At You",
    nsb: "Not Subtweeting",
    x: "Sexual Intent",
    sx: "Sexual Intent",
    nx: "Non-Sexual Intent",
    nsx: "Non-Sexual Intent",
    rh: "Rhetorical Question",
    rt: "Rhetorical Question",
    t: "Teasing",
    ij: "Inside Joke",
    m: "Metaphorically",
    li: "Literally",
    hyp: "Hyperbole",
    ex: "Exaggeration",
    f: "Fake",
    q: "Quote",
    th: "Threat",
    cb: "Clickbait",
    ref: "Reference",
    nf: "Not Forced",
    nbr: "Not Being Rude",
    ot: "Off-Topic",
    nj: "Not Joking",
    naj: "Not A Joke",
};

const settings = definePluginSettings({
    prefix: {
        type: OptionType.STRING,
        description: "Prefix character(s) for tone indicators.",
        default: "/",
    },
    customIndicators: {
        type: OptionType.STRING,
        description: "Custom tone indicators (format: jk=Joking; srs=Serious)",
        default: "",
    },
});

function getMergedIndicators(): Record<string, string> {
    const merged: Record<string, string> = { ...DEFAULT_INDICATORS };
    const raw = settings.store.customIndicators || "";
    for (const entry of raw.split(";")) {
        const [key, ...rest] = entry.split("=");
        if (key && rest.length > 0) {
            merged[key.trim().toLowerCase()] = rest.join("=").trim();
        }
    }
    return merged;
}

function findIndicators(text: string): { tag: string; desc: string }[] {
    if (!text) return [];
    const map = getMergedIndicators();
    const keys = Object.keys(map)
        .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .sort((a, b) => b.length - a.length);
    if (keys.length === 0) return [];

    const prefix = settings.store.prefix || "/";
    const escPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?:^|\\s)${escPrefix}(${keys.join("|")})(?=\\s|$|[^\\s\\w/])`, "gi");

    const seen = new Set<string>();
    const found: { tag: string; desc: string }[] = [];
    for (const match of text.matchAll(regex)) {
        const tag = match[1].toLowerCase();
        if (seen.has(tag)) continue;
        seen.add(tag);
        const desc = map[tag];
        if (desc) found.push({ tag: `${prefix}${tag}`, desc });
    }
    return found;
}

let accessoryRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "ToneIndicators",
    description: "Displays tone indicator meanings (/j, /srs, /gen, etc.) below messages.",
    authors: [EquicordDevs.Equicord],
    settings,
    start() {
        accessoryRemover = phoenix.ui.addMessageAccessory({
            placement: "content",
            render(ctx) {
                const content = ctx.message?.content ?? "";
                const items = findIndicators(content);
                if (items.length === 0) return null;
                return {
                    text: items.map((i) => `${i.tag}: ${i.desc}`).join(" · "),
                    color: 0xff949ba4,
                };
            },
        });
    },
    stop() {
        accessoryRemover?.();
        accessoryRemover = null;
    },
});
