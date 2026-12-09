import { MessageObject } from "@api/MessageEvents";
import definePlugin, { EquicordDevs } from "@utils/types";

function unindentBlock(str: string): string {
    const normalized = str.replace(/\t/g, "    ");
    const minIndent =
        normalized
            .match(/^ *(?=\S)/gm)
            ?.reduce((prev, curr) => Math.min(prev, curr.length), Infinity) ?? 0;

    if (!minIndent || !Number.isFinite(minIndent)) return normalized;
    return normalized.replace(new RegExp(`^ {${minIndent}}`, "gm"), "");
}

function unindentMessage(msg: MessageObject): void {
    msg.content = msg.content.replace(/```(.|\n)*?```/g, (block) => {
        const lines = block.split("\n");
        if (lines.length < 2) return block;
        let suffix = "";
        if (lines[lines.length - 1] === "```") suffix = lines.pop() ?? "";
        return `${lines[0]}\n${unindentBlock(lines.slice(1).join("\n"))}\n${suffix}`;
    });
}

export default definePlugin({
    name: "Unindent",
    description: "Trims leading indentation from codeblocks before sending and editing",
    authors: [EquicordDevs.Ven],
    onBeforeMessageSend(_cid, msg) {
        unindentMessage(msg);
    },
    onBeforeMessageEdit(_cid, _mid, msg) {
        unindentMessage(msg);
    },
});
