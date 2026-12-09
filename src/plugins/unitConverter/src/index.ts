import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/clipboard";
import { showToast } from "@utils/discord";
import definePlugin, { Devs, OptionType } from "@utils/types";

const settings = definePluginSettings({
    myUnits: {
        type: OptionType.SELECT,
        description: "The units you use and want messages converted to",
        options: [
            { default: true, label: "Imperial", value: "imperial" },
            { label: "Metric", value: "metric" },
        ],
    },
    autoAccessory: {
        type: OptionType.BOOLEAN,
        description: "Automatically show converted units under messages",
        default: true,
    },
});

const IMPERIAL_RULES: { regex: RegExp; convert: (...g: string[]) => string }[] = [
    {
        regex: /(-?\d+(?:\.\d+)?)°?(f)(?!\w)/gi,
        convert: (_m, n) => `${(((parseFloat(n) - 32) * 5) / 9).toFixed(2)}°C`,
    },
    {
        regex: /(\d+)(') ?(\d+(?:\.\d+)?)("|'')?/g,
        convert: (_m, ft, _q, inch) =>
            `${(parseFloat(ft) / 3.281 + parseFloat(inch) / 39.37).toFixed(2)}m`,
    },
    {
        regex: /(\d+(?:\.\d+)?) *(f(ee)?t)(?! *\d)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 3.281).toFixed(2)}m`,
    },
    {
        regex: /(\d+(?:\.\d+)?) *(in(?:ches?)?)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 2.54).toFixed(2)}cm`,
    },
    {
        regex: /(\d+(?:\.\d+)?) *(lbs?|pounds?)(?! ?\d)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 2.205).toFixed(2)}kg`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(ounces?|oz)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) * 28.35).toFixed(2)}g`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(m(?:p|\/)h)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) * 1.609).toFixed(2)}km/h`,
    },
];

const METRIC_RULES: { regex: RegExp; convert: (...g: string[]) => string }[] = [
    {
        regex: /(-?\d+(?:\.\d+)?)\s?°?c(?!\w)/gi,
        convert: (_m, n) => `${((parseFloat(n) * 9) / 5 + 32).toFixed(2)}°F`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(cm|centimeters?)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 2.54).toFixed(2)}in`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(meters?|m)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) * 3.281).toFixed(2)}ft`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(km|kilometers?|kms?)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 1.609).toFixed(2)}mi`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(grams?|g)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 28.35).toFixed(2)}oz`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(kg|kilo(?:gram)?s?)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) * 2.205).toFixed(2)}lb`,
    },
    {
        regex: /(\d+(?:\.\d+)?) ?(km\/h|kmph|kph|kilometers?\/?h)(?!\w)/gi,
        convert: (_m, n) => `${(parseFloat(n) / 1.609).toFixed(2)}mph`,
    },
];

function convertText(text: string): string {
    const rules = settings.store.myUnits === "imperial" ? METRIC_RULES : IMPERIAL_RULES;
    let out = text;
    for (const rule of rules) {
        out = out.replace(rule.regex, rule.convert);
    }
    return out;
}

let actionRemover: Phoenix.Remover | null = null;
let accessoryRemover: Phoenix.Remover | null = null;

export default definePlugin({
    name: "UnitConverter",
    description: "Converts metric units to imperial units and vice versa.",
    authors: [Devs.sadan],
    settings,
    start() {
        actionRemover = phoenix.ui.addMessageAction({
            label: "Convert Units",
            visible(ctx) {
                const raw = ctx.message?.content ?? "";
                return Boolean(raw) && convertText(raw) !== raw;
            },
            async onPress(ctx) {
                const raw = ctx.message?.content ?? "";
                const converted = convertText(raw);
                if (!raw || converted === raw) {
                    showToast("No convertible units found.");
                    return;
                }
                const picked = await phoenix.ui.showSheet({
                    title: "Converted Units",
                    text: converted,
                    options: ["Copy", "Close"],
                });
                if (picked === 0) copyWithToast(converted, "Converted text copied!");
            },
        });

        accessoryRemover = phoenix.ui.addMessageAccessory({
            placement: "content",
            render(ctx) {
                if (!settings.store.autoAccessory) return null;
                const raw = ctx.message?.content ?? "";
                if (!raw) return null;
                const converted = convertText(raw);
                if (converted === raw) return null;
                return { text: `Converted: ${converted}`, color: 0xff949ba4 };
            },
        });
    },
    stop() {
        actionRemover?.();
        accessoryRemover?.();
        actionRemover = null;
        accessoryRemover = null;
    },
});
