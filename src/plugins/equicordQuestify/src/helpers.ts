import type {
    ActiveQuestJob,
    AutoCompleteKind,
    QuestFilterTab,
    QuestSortMode,
    QuestStatusKind,
    RawQuest,
    RawQuestTask,
    SelectedQuestTask,
} from "./types";

const TASK_PRIORITY: readonly string[] = [
    "WATCH_VIDEO",
    "WATCH_VIDEO_ON_MOBILE",
    "PLAY_ON_DESKTOP",
    "PLAY_ACTIVITY",
    "STREAM_ON_DESKTOP",
    "PLAY_ON_DESKTOP_V2",
    "PLAY_ON_PLAYSTATION",
    "PLAY_ON_XBOX",
    "ACHIEVEMENT_IN_ACTIVITY",
    "ACHIEVEMENT_IN_GAME",
];

const VIDEO_TASKS = new Set(["WATCH_VIDEO", "WATCH_VIDEO_ON_MOBILE"]);
const HEARTBEAT_TASKS = new Set([
    "PLAY_ON_DESKTOP",
    "PLAY_ON_DESKTOP_V2",
    "STREAM_ON_DESKTOP",
    "PLAY_ACTIVITY",
    "PLAY_ON_PLAYSTATION",
    "PLAY_ON_XBOX",
]);

export function classifyTaskKind(taskType: string): AutoCompleteKind {
    if (VIDEO_TASKS.has(taskType)) return "watch";
    if (HEARTBEAT_TASKS.has(taskType)) return "heartbeat";
    if (taskType === "ACHIEVEMENT_IN_ACTIVITY" || taskType === "ACHIEVEMENT_IN_GAME") return "manual";
    return "none";
}

export function getQuestName(quest: RawQuest): string {
    return (
        quest.config?.messages?.quest_name ||
        quest.config?.messages?.game_title ||
        quest.config?.application?.name ||
        `Quest ${quest.id}`
    );
}

export function getQuestPublisher(quest: RawQuest): string {
    return (
        quest.config?.messages?.game_publisher ||
        quest.config?.messages?.game_title ||
        quest.config?.application?.name ||
        "Discord"
    );
}

export function getQuestRewardLabel(quest: RawQuest): string {
    const rewards = quest.config?.rewards_config?.rewards ?? [];
    if (rewards.length === 0) return "Quest Reward";
    const labels = rewards
        .map((r) => {
            if (r.messages?.name) return r.messages.name;
            if (typeof r.orb_quantity === "number" && r.orb_quantity > 0) {
                return `${r.orb_quantity} Discord Orbs`;
            }
            return "Reward";
        })
        .filter(Boolean);
    return labels.join(", ") || "Quest Reward";
}

export function getQuestTasks(quest: RawQuest): RawQuestTask[] {
    const map = quest.config?.task_config_v2?.tasks ?? quest.config?.task_config?.tasks ?? {};
    const out: RawQuestTask[] = [];
    for (const [key, task] of Object.entries(map)) {
        if (!task || typeof task !== "object") continue;
        const resolvedType = task.type ?? task.event_name ?? key;
        out.push({
            ...task,
            type: resolvedType,
        });
    }
    return out;
}

export function selectQuestTask(quest: RawQuest): SelectedQuestTask | null {
    const tasks = getQuestTasks(quest);
    if (tasks.length === 0) return null;

    const sorted = [...tasks].sort((a, b) => {
        const ia = TASK_PRIORITY.indexOf(a.type ?? "");
        const ib = TASK_PRIORITY.indexOf(b.type ?? "");
        const pa = ia === -1 ? 999 : ia;
        const pb = ib === -1 ? 999 : ib;
        return pa - pb;
    });

    const chosen = sorted[0];
    const type = chosen.type ?? "UNKNOWN";
    return {
        type,
        target: Math.max(1, Number(chosen.target ?? 1)),
        kind: classifyTaskKind(type),
        applicationId: chosen.applications?.[0]?.id ?? quest.config?.application?.id,
    };
}

export function getQuestStoredProgress(quest: RawQuest, task: SelectedQuestTask | null): number {
    if (!task) return 0;
    if (quest.user_status?.completed_at) return task.target;
    const progMap = quest.user_status?.progress ?? {};
    if (VIDEO_TASKS.has(task.type)) {
        const w = progMap.WATCH_VIDEO?.value ?? 0;
        const m = progMap.WATCH_VIDEO_ON_MOBILE?.value ?? 0;
        return Math.max(w, m);
    }
    return Number(progMap[task.type]?.value ?? 0);
}

export function isQuestExpired(quest: RawQuest, now = Date.now()): boolean {
    const exp = quest.config?.expires_at;
    if (!exp) return false;
    const ms = Date.parse(exp);
    return Number.isFinite(ms) && ms <= now;
}

export function getQuestStatus(quest: RawQuest, ignoredIds: ReadonlySet<string>, now = Date.now()): QuestStatusKind {
    if (quest.user_status?.claimed_at) return "CLAIMED";
    if (ignoredIds.has(quest.id)) return "IGNORED";
    if (isQuestExpired(quest, now)) return "EXPIRED";
    return "UNCLAIMED";
}

export function formatDuration(totalSeconds: number): string {
    const s = Math.max(0, Math.round(totalSeconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${rem}s`;
    return `${rem}s`;
}

export function formatShortDate(iso?: string | null): string {
    if (!iso) return "N/A";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return iso;
    const d = new Date(ms);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
}

export function formatTaskLabel(taskType: string): string {
    switch (taskType) {
        case "WATCH_VIDEO":
            return "Watch Video";
        case "WATCH_VIDEO_ON_MOBILE":
            return "Watch Mobile Video";
        case "PLAY_ON_DESKTOP":
        case "PLAY_ON_DESKTOP_V2":
            return "Play on Desktop";
        case "STREAM_ON_DESKTOP":
            return "Stream on Desktop";
        case "PLAY_ACTIVITY":
            return "Play Activity";
        case "PLAY_ON_PLAYSTATION":
            return "Play on PlayStation";
        case "PLAY_ON_XBOX":
            return "Play on Xbox";
        case "ACHIEVEMENT_IN_ACTIVITY":
            return "Achievement (Activity)";
        case "ACHIEVEMENT_IN_GAME":
            return "Achievement (In-Game)";
        default:
            return taskType;
    }
}

export interface ExcludedTerm {
    field: "all" | "name" | "game" | "publisher";
    value: string;
}

export function parseExcludedTerms(raw: string): ExcludedTerm[] {
    if (!raw) return [];
    const out: ExcludedTerm[] = [];
    for (const part of raw.split(",")) {
        const trimmed = part.trim().toLowerCase();
        if (!trimmed) continue;
        const colon = trimmed.indexOf(":");
        if (colon > 0) {
            const prefix = trimmed.slice(0, colon).trim();
            const val = trimmed.slice(colon + 1).trim();
            if (!val) continue;
            if (prefix === "name" || prefix === "quest") {
                out.push({ field: "name", value: val });
                continue;
            }
            if (prefix === "game" || prefix === "title") {
                out.push({ field: "game", value: val });
                continue;
            }
            if (prefix === "pub" || prefix === "publisher") {
                out.push({ field: "publisher", value: val });
                continue;
            }
        }
        out.push({ field: "all", value: trimmed });
    }
    return out;
}

export function matchesExcludedTerms(quest: RawQuest, terms: readonly ExcludedTerm[]): boolean {
    if (terms.length === 0) return false;
    const qName = getQuestName(quest).toLowerCase();
    const gTitle = (quest.config?.messages?.game_title ?? "").toLowerCase();
    const gPub = getQuestPublisher(quest).toLowerCase();

    for (const term of terms) {
        if (term.field === "name" && qName.includes(term.value)) return true;
        if (term.field === "game" && gTitle.includes(term.value)) return true;
        if (term.field === "publisher" && gPub.includes(term.value)) return true;
        if (term.field === "all" && (qName.includes(term.value) || gTitle.includes(term.value) || gPub.includes(term.value))) {
            return true;
        }
    }
    return false;
}

export interface HideResponsePolicy {
    hideClaimed: boolean;
    hideIgnored: boolean;
    hideExpired: boolean;
    ignoredIds: ReadonlySet<string>;
    hiddenTerms: readonly ExcludedTerm[];
}

export function filterQuestsForResponse(quests: RawQuest[], policy: HideResponsePolicy, now = Date.now()): RawQuest[] {
    return quests.filter((q) => {
        const status = getQuestStatus(q, policy.ignoredIds, now);
        if (policy.hideClaimed && status === "CLAIMED") return false;
        if (policy.hideIgnored && status === "IGNORED") return false;
        if (policy.hideExpired && status === "EXPIRED") return false;
        if (matchesExcludedTerms(q, policy.hiddenTerms)) return false;
        return true;
    });
}

const STATUS_WEIGHT: Record<QuestStatusKind, number> = {
    UNCLAIMED: 0,
    IGNORED: 1,
    CLAIMED: 2,
    EXPIRED: 3,
};

export function sortQuestList(
    quests: RawQuest[],
    mode: QuestSortMode,
    ignoredIds: ReadonlySet<string>,
    now = Date.now()
): RawQuest[] {
    return [...quests].sort((a, b) => {
        if (mode === "EXPIRING") {
            const ea = Date.parse(a.config?.expires_at ?? "") || Number.MAX_SAFE_INTEGER;
            const eb = Date.parse(b.config?.expires_at ?? "") || Number.MAX_SAFE_INTEGER;
            return ea - eb;
        }
        if (mode === "NEWEST") {
            const sa = Date.parse(a.config?.starts_at ?? "") || 0;
            const sb = Date.parse(b.config?.starts_at ?? "") || 0;
            return sb - sa;
        }
        const sa = STATUS_WEIGHT[getQuestStatus(a, ignoredIds, now)];
        const sb = STATUS_WEIGHT[getQuestStatus(b, ignoredIds, now)];
        if (sa !== sb) return sa - sb;
        // Enrolled / completed quests surface first within same bucket
        const ca = a.user_status?.completed_at ? 0 : a.user_status?.enrolled_at ? 1 : 2;
        const cb = b.user_status?.completed_at ? 0 : b.user_status?.enrolled_at ? 1 : 2;
        if (ca !== cb) return ca - cb;
        const ea = Date.parse(a.config?.expires_at ?? "") || Number.MAX_SAFE_INTEGER;
        const eb = Date.parse(b.config?.expires_at ?? "") || Number.MAX_SAFE_INTEGER;
        return ea - eb;
    });
}

export function filterQuestsByTab(
    quests: RawQuest[],
    tab: QuestFilterTab,
    ignoredIds: ReadonlySet<string>,
    activeJobs: ReadonlyMap<string, ActiveQuestJob>,
    now = Date.now()
): RawQuest[] {
    return quests.filter((q) => {
        if (tab === "ALL") return true;
        if (tab === "ACTIVE") return activeJobs.has(q.id) || (Boolean(q.user_status?.enrolled_at) && !q.user_status?.claimed_at && !isQuestExpired(q, now));
        return getQuestStatus(q, ignoredIds, now) === tab;
    });
}

export function formatServerButtonLabel(unclaimedCount: number, jobs: readonly ActiveQuestJob[]): string {
    if (jobs.length > 0) {
        const top = jobs[0];
        const pct = Math.min(100, Math.floor((top.progress / Math.max(1, top.target)) * 100));
        return `Q ${pct}%`;
    }
    if (unclaimedCount > 0) {
        return `Q:${unclaimedCount}`;
    }
    return "Quests";
}

export function buildEnrollPayload(): Record<string, unknown> {
    return {
        location: 11,
        is_targeted: false,
        metadata_raw: null,
        metadata_sealed: null,
        traffic_metadata_raw: null,
        traffic_metadata_sealed: null,
    };
}

export function buildVideoProgressPayload(timestampSeconds: number): { timestamp: number } {
    return {
        timestamp: Math.max(0, Math.round(timestampSeconds * 100) / 100),
    };
}

export function buildHeartbeatPayload(
    taskType: string,
    terminal: boolean,
    userId: string | null,
    applicationId?: string
): Record<string, unknown> {
    const uid = userId || "0";
    const body: Record<string, unknown> = {
        terminal,
    };
    if (taskType === "STREAM_ON_DESKTOP") {
        body.stream_key = `call:0:${uid}`;
    } else if (applicationId) {
        body.application_id = applicationId;
    }
    return body;
}

export function buildClaimRewardPayload(): { platform: number; location: number } {
    return {
        platform: 0,
        location: 11,
    };
}
