import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { definePluginSettings } from "@api/Settings";
import { sendMessage, showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";

const log = new Logger("ScheduledMessages");
const STORAGE_KEY = "scheduled_jobs";

interface ScheduledJob {
    id: string;
    channelId: string;
    content: string;
    sendAt: number;
}

const settings = definePluginSettings({
    showNotifications: {
        type: OptionType.BOOLEAN,
        description: "Show toast notification when a scheduled message is sent.",
        default: true,
    },
});

const cancelledIds = new Set<string>();
let activePlugin = true;

function loadJobs(): ScheduledJob[] {
    return phoenix.storage.get<ScheduledJob[]>(STORAGE_KEY) ?? [];
}

function saveJobs(jobs: ScheduledJob[]): void {
    phoenix.storage.set(STORAGE_KEY, jobs);
}

async function waitAndSend(job: ScheduledJob): Promise<void> {
    while (activePlugin && !cancelledIds.has(job.id)) {
        const remaining = job.sendAt - Date.now();
        if (remaining <= 0) break;
        // phoenix.sleep caps at 60 minutes per call; sleep in <=30m steps
        await sleep(Math.min(remaining, 30 * 60_000));
    }

    if (!activePlugin || cancelledIds.has(job.id)) {
        cancelledIds.delete(job.id);
        return;
    }

    try {
        await sendMessage(job.channelId, { content: job.content });
        if (settings.store.showNotifications) {
            showToast("Scheduled message sent!");
        }
    } catch (err) {
        log.error(`Failed to send scheduled message ${job.id}:`, err);
        showToast("Failed to send scheduled message.");
    } finally {
        saveJobs(loadJobs().filter((j) => j.id !== job.id));
    }
}

export default definePlugin({
    name: "ScheduledMessages",
    description: "Schedule messages to send after a delay (/schedule, /scheduled-list, /scheduled-cancel).",
    authors: [EquicordDevs.mmeta, EquicordDevs.Equicord],
    settings,
    start() {
        activePlugin = true;
        const now = Date.now();
        const jobs = loadJobs();
        for (const job of jobs) {
            if (job.sendAt >= now - 60_000) {
                void waitAndSend(job);
            }
        }
    },
    stop() {
        activePlugin = false;
    },
    commands: [
        {
            name: "schedule",
            description: "Schedule a message in this channel after N minutes",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "minutes",
                    description: "Minutes to wait before sending",
                    type: ApplicationCommandOptionType.NUMBER,
                    required: true,
                },
                {
                    name: "message",
                    description: "Message content to send",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args, ctx) {
                const mins = Math.max(0.1, Number(findOption(args, "minutes", 1)) || 1);
                const content = String(findOption(args, "message", "")).trim();
                if (!content || !ctx.channel.id) {
                    sendBotMessage(ctx.channel.id, { content: "Message and channel are required." });
                    return;
                }
                const id = String(Date.now()).slice(-6);
                const job: ScheduledJob = {
                    id,
                    channelId: ctx.channel.id,
                    content,
                    sendAt: Date.now() + Math.round(mins * 60_000),
                };
                const jobs = loadJobs();
                jobs.push(job);
                saveJobs(jobs);
                void waitAndSend(job);
                sendBotMessage(ctx.channel.id, {
                    content: `Scheduled message \`#${id}\` in ${mins} minute(s) (<t:${Math.round(job.sendAt / 1000)}:R>).`,
                });
            },
        },
        {
            name: "scheduled-list",
            description: "List pending scheduled messages",
            inputType: ApplicationCommandInputType.BOT,
            execute(_args, ctx) {
                const jobs = loadJobs();
                const lines = jobs.map(
                    (j) =>
                        `\`#${j.id}\` (<t:${Math.round(j.sendAt / 1000)}:R>) in <#${j.channelId}>: ${j.content.slice(0, 60)}`
                );
                sendBotMessage(ctx.channel.id, {
                    content: lines.join("\n") || "No scheduled messages pending.",
                });
            },
        },
        {
            name: "scheduled-cancel",
            description: "Cancel a pending scheduled message by ID",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "id",
                    description: "Scheduled message ID from /scheduled-list",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args, ctx) {
                const id = String(findOption(args, "id", "")).replace(/^#/, "").trim();
                const jobs = loadJobs();
                const filtered = jobs.filter((j) => j.id !== id);
                if (filtered.length === jobs.length) {
                    sendBotMessage(ctx.channel.id, { content: `Scheduled message \`#${id}\` not found.` });
                    return;
                }
                cancelledIds.add(id);
                saveJobs(filtered);
                sendBotMessage(ctx.channel.id, { content: `Cancelled scheduled message \`#${id}\`.` });
            },
        },
    ],
});
