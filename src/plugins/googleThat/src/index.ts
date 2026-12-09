import { ApplicationCommandOptionType, findOption } from "@api/Commands";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const searchEngines: Record<string, string> = {
    Google: "https://www.google.com/search?q=",
    Bing: "https://www.bing.com/search?q=",
    Yahoo: "https://search.yahoo.com/search?p=",
    DuckDuckGo: "https://duckduckgo.com/?q=",
    Baidu: "https://www.baidu.com/s?wd=",
    Yandex: "https://yandex.com/search/?text=",
    Ecosia: "https://www.ecosia.org/search?q=",
    Ask: "https://www.ask.com/web?q=",
    AOL: "https://search.aol.com/aol/search?q=",
    LetMeGoogleThatForYou: "https://letmegooglethat.com/?q=",
};

const settings = definePluginSettings({
    hyperlink: {
        type: OptionType.BOOLEAN,
        description: "Hyperlink the sent URL with the query as the label",
        default: false,
    },
    embed: {
        type: OptionType.BOOLEAN,
        description: "Allow Discord to render an embed for the link",
        default: true,
    },
    defaultEngine: {
        type: OptionType.SELECT,
        description: "The search engine to use",
        options: Object.keys(searchEngines).map((key, index) => ({
            label: key,
            value: key,
            default: index === 0,
        })),
    },
    customEngineURL: {
        description: "Custom search engine base URL (overrides defaultEngine if set)",
        type: OptionType.STRING,
        default: "",
    },
});

function buildSearchMessage(query: string): string {
    const base =
        settings.store.customEngineURL.trim() ||
        searchEngines[String(settings.store.defaultEngine)] ||
        searchEngines.Google;
    const queryURL = `${base}${encodeURIComponent(query)}`;

    if (settings.store.hyperlink && !settings.store.embed) {
        return `[${query}](<${queryURL}>)`;
    }
    if (settings.store.hyperlink) {
        return `[${query}](${queryURL})`;
    }
    if (!settings.store.embed) {
        return `<${queryURL}>`;
    }
    return queryURL;
}

export default definePlugin({
    name: "GoogleThat",
    description: "Adds a /googlethat command to send an internet search link",
    authors: [EquicordDevs.Samwich, EquicordDevs.KrystalSkull],
    settings,
    commands: [
        {
            name: "googlethat",
            description: "Send a search engine link",
            options: [
                {
                    name: "input",
                    description: "The search query",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute: (opts) => ({
                content: buildSearchMessage(findOption(opts, "input", "")),
            }),
        },
    ],
});
