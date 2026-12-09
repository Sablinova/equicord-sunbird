import { addMessagePreSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings, OptionType } from "@api/Settings";
import { Logger } from "@utils/Logger";
import definePlugin from "@utils/types";

const log = new Logger("TextReplace");

interface ReplaceRule {
    find: string;
    replace: string;
    regex?: boolean;
    onlyIfIncludes?: string;
}

const settings = definePluginSettings({
    rulesJson: {
        type: OptionType.STRING,
        description:
            'JSON array of rules: [{"find":"teh","replace":"the","regex":false}]',
        default: '[{"find":"teh","replace":"the","regex":false}]',
    },
});

function parseRules(raw: string): ReplaceRule[] {
    try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed.filter(
            (r): r is ReplaceRule =>
                Boolean(r) && typeof r.find === "string" && typeof r.replace === "string"
        );
    } catch (err) {
        log.warn("Invalid rulesJson:", err);
        return [];
    }
}

const onPreSend = (_channelId: string, msg: { content: string }) => {
    const rules = parseRules(settings.store.rulesJson);
    for (const rule of rules) {
        if (!rule.find) continue;
        if (rule.onlyIfIncludes && !msg.content.includes(rule.onlyIfIncludes)) continue;

        if (rule.regex) {
            try {
                const pattern = new RegExp(rule.find, "g");
                msg.content = msg.content.replace(pattern, rule.replace);
            } catch (err) {
                log.warn(`Invalid regex "${rule.find}":`, err);
            }
        } else {
            msg.content = msg.content.split(rule.find).join(rule.replace);
        }
    }
};

export default definePlugin({
    name: "TextReplace",
    description: "Replaces text in outgoing messages according to configured rules",
    authors: [{ name: "Equicord-Sunbird", id: "0" }],
    settings,
    start() {
        addMessagePreSendListener(onPreSend);
    },
    stop() {
        removeMessagePreSendListener(onPreSend);
    },
});
