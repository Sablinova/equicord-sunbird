import { addMessagePreSendListener, removeMessagePreSendListener } from "@api/MessageEvents";
import { definePluginSettings, OptionType } from "@api/Settings";
import definePlugin from "@utils/types";

const settings = definePluginSettings({
    installAnsiBlock: {
        type: OptionType.BOOLEAN,
        description: "Wrap > lines in ```ansi green blocks instead of leaving Markdown quotes",
        default: true,
    },
});

const onPreSend = (_channelId: string, msg: { content: string }) => {
    if (!settings.store.installAnsiBlock) return;
    if (!msg.content.startsWith(">") || msg.content.startsWith(">>") || msg.content.startsWith("> ")) {
        return;
    }

    const lines = msg.content.split("\n");
    const allGreentext = lines.every((line) => line.startsWith(">") && !line.startsWith(">>"));
    if (!allGreentext) return;

    msg.content = `\`\`\`ansi\n\u001b[0;32m${msg.content}\n\`\`\``;
};

export default definePlugin({
    name: "Greentext",
    description: "Formats >greentext messages using green ANSI codeblocks",
    authors: [{ name: "Equicord-Sunbird", id: "0" }],
    settings,
    start() {
        addMessagePreSendListener(onPreSend);
    },
    stop() {
        removeMessagePreSendListener(onPreSend);
    },
});
