import { sleep } from "@utils/misc";
import { Logger } from "@utils/Logger";
import { RestAPI } from "@webpack/common";
import {
    buildClaimRewardPayload,
    buildEnrollPayload,
    buildHeartbeatPayload,
    buildVideoProgressPayload,
    getQuestName,
    getQuestStoredProgress,
    selectQuestTask,
} from "./helpers";
import type { ActiveQuestJob, RawQuest, RawQuestUserStatus } from "./types";

const log = new Logger("EquicordQuestify");

export interface CompletionCallbacks {
    isActive(): boolean;
    getUserId(): string | null;
    isVideoFaster(): boolean;
    onProgress(): void;
    onQuestUpdated(questId: string, userStatus: RawQuestUserStatus): void;
    onQuestCompleted(quest: RawQuest): void;
}

export async function fetchAllQuests(): Promise<RawQuest[]> {
    const res = await RestAPI.get({ url: "/quests/@me" });
    const list = res.body?.quests;
    return Array.isArray(list) ? (list as RawQuest[]) : [];
}

export async function fetchQuest(questId: string): Promise<RawQuest | null> {
    try {
        const res = await RestAPI.get({ url: `/quests/${questId}` });
        const body = res.body;
        if (body && typeof body === "object" && (body.id || body.config)) {
            return body as RawQuest;
        }
        return null;
    } catch {
        return null;
    }
}

export async function enrollInQuest(questId: string): Promise<RawQuestUserStatus | null> {
    const res = await RestAPI.post({
        url: `/quests/${questId}/enroll`,
        body: buildEnrollPayload(),
    });
    return (res.body?.user_status ?? res.body ?? null) as RawQuestUserStatus | null;
}

export async function claimQuestReward(questId: string): Promise<RawQuestUserStatus | null> {
    const res = await RestAPI.post({
        url: `/quests/${questId}/claim-reward`,
        body: buildClaimRewardPayload(),
    });
    return (res.body?.user_status ?? res.body ?? null) as RawQuestUserStatus | null;
}

function extractUserStatus(body: unknown): RawQuestUserStatus | null {
    if (!body || typeof body !== "object") return null;
    const obj = body as Record<string, unknown>;
    if (obj.user_status && typeof obj.user_status === "object") {
        return obj.user_status as RawQuestUserStatus;
    }
    if ("enrolled_at" in obj || "completed_at" in obj || "progress" in obj) {
        return obj as unknown as RawQuestUserStatus;
    }
    return null;
}

async function waitInterruptible(ms: number, job: ActiveQuestJob, isActive: () => boolean): Promise<boolean> {
    let remaining = Math.max(0, ms);
    while (remaining > 0 && !job.cancelled && isActive()) {
        const slice = Math.min(remaining, 1000);
        await sleep(slice);
        remaining -= slice;
    }
    return !job.cancelled && isActive();
}

export async function runAutoCompleteJob(
    quest: RawQuest,
    job: ActiveQuestJob,
    cb: CompletionCallbacks
): Promise<boolean> {
    const task = selectQuestTask(quest);
    if (!task || (task.kind !== "watch" && task.kind !== "heartbeat")) {
        return false;
    }

    try {
        if (!quest.user_status?.enrolled_at) {
            job.status = "enrolling";
            cb.onProgress();
            const enrolledStatus = await enrollInQuest(quest.id);
            if (job.cancelled || !cb.isActive()) return false;
            if (enrolledStatus) {
                quest = { ...quest, user_status: { ...quest.user_status, ...enrolledStatus } };
                cb.onQuestUpdated(quest.id, quest.user_status!);
            }
        }

        if (quest.user_status?.completed_at) {
            job.progress = job.target;
            cb.onProgress();
            cb.onQuestCompleted(quest);
            return true;
        }

        job.status = "running";
        cb.onProgress();

        if (job.kind === "watch") {
            return await runVideoCompletion(quest, job, cb);
        }
        return await runHeartbeatCompletion(quest, job, cb, task.applicationId);
    } catch (err) {
        log.error(`Auto-complete failed for ${getQuestName(quest)} (${quest.id}):`, err);
        return false;
    }
}

async function runVideoCompletion(
    quest: RawQuest,
    job: ActiveQuestJob,
    cb: CompletionCallbacks
): Promise<boolean> {
    let current = Math.max(0, job.progress);
    const target = job.target;

    while (!job.cancelled && cb.isActive()) {
        const faster = cb.isVideoFaster();
        const increment = faster ? 10 : 7;
        const sleepMs = faster ? 1500 : 7000;
        const nextTimestamp = Math.min(target, current === 0 ? 1 : current + increment);

        const res = await RestAPI.post({
            url: `/quests/${quest.id}/video-progress`,
            body: buildVideoProgressPayload(nextTimestamp),
        });

        current = nextTimestamp;
        const updated = extractUserStatus(res.body);
        if (updated) {
            quest = { ...quest, user_status: { ...quest.user_status, ...updated } };
            cb.onQuestUpdated(quest.id, quest.user_status!);
            const srvProg = updated.progress?.[job.taskType]?.value;
            if (typeof srvProg === "number" && srvProg > current) {
                current = srvProg;
            }
        }

        job.progress = Math.min(target, current);
        cb.onProgress();

        if (updated?.completed_at || current >= target) {
            if (!updated?.completed_at) {
                await RestAPI.post({
                    url: `/quests/${quest.id}/video-progress`,
                    body: buildVideoProgressPayload(target),
                }).catch(() => null);
            }
            job.progress = target;
            cb.onProgress();
            cb.onQuestCompleted(quest);
            return true;
        }

        const keepGoing = await waitInterruptible(sleepMs, job, cb.isActive);
        if (!keepGoing) return false;
    }

    return false;
}

async function runHeartbeatCompletion(
    quest: RawQuest,
    job: ActiveQuestJob,
    cb: CompletionCallbacks,
    applicationId?: string
): Promise<boolean> {
    const target = job.target;
    let progress = Math.max(0, getQuestStoredProgress(quest, selectQuestTask(quest)));
    job.progress = progress;
    cb.onProgress();

    while (!job.cancelled && cb.isActive()) {
        const res = await RestAPI.post({
            url: `/quests/${quest.id}/heartbeat`,
            body: buildHeartbeatPayload(job.taskType, false, cb.getUserId(), applicationId),
        });

        const updated = extractUserStatus(res.body);
        if (updated) {
            quest = { ...quest, user_status: { ...quest.user_status, ...updated } };
            cb.onQuestUpdated(quest.id, quest.user_status!);
            const srvValue = updated.progress?.[job.taskType]?.value;
            if (typeof srvValue === "number") {
                progress = srvValue;
            } else {
                progress = Math.min(target, progress + 25);
            }
        } else {
            progress = Math.min(target, progress + 25);
        }

        job.progress = Math.min(target, progress);
        cb.onProgress();

        if (updated?.completed_at || progress >= target) {
            await RestAPI.post({
                url: `/quests/${quest.id}/heartbeat`,
                body: buildHeartbeatPayload(job.taskType, true, cb.getUserId(), applicationId),
            }).catch(() => null);
            job.progress = target;
            cb.onProgress();
            cb.onQuestCompleted(quest);
            return true;
        }

        const remainingMs = Math.max(1000, (target - progress) * 1000 + 1000);
        const sleepMs = Math.min(remainingMs, 30_000);
        const keepGoing = await waitInterruptible(sleepMs, job, cb.isActive);
        if (!keepGoing) {
            await RestAPI.post({
                url: `/quests/${quest.id}/heartbeat`,
                body: buildHeartbeatPayload(job.taskType, true, cb.getUserId(), applicationId),
            }).catch(() => null);
            return false;
        }
    }

    return false;
}
