import { ApplicationCommandInputType, ApplicationCommandOptionType, findOption, sendBotMessage } from "@api/Commands";
import { Notifications } from "@api/Notifications";
import { definePluginSettings } from "@api/Settings";
import { copyWithToast } from "@utils/clipboard";
import { showToast } from "@utils/discord";
import { Logger } from "@utils/Logger";
import { sleep } from "@utils/misc";
import definePlugin, { EquicordDevs, OptionType } from "@utils/types";
import {
    claimQuestReward,
    enrollInQuest,
    fetchAllQuests,
    fetchQuest,
    runAutoCompleteJob,
} from "./completion";
import {
    filterQuestsByTab,
    filterQuestsForResponse,
    formatDuration,
    formatServerButtonLabel,
    formatShortDate,
    formatTaskLabel,
    getQuestName,
    getQuestPublisher,
    getQuestRewardLabel,
    getQuestStatus,
    getQuestStoredProgress,
    parseExcludedTerms,
    selectQuestTask,
    sortQuestList,
} from "./helpers";
import type {
    ActiveQuestJob,
    PersistedQuestifyState,
    QuestFilterTab,
    QuestSortMode,
    RawQuest,
    RawQuestUserStatus,
} from "./types";

const log = new Logger("EquicordQuestify");
const STORAGE_KEY = "equicord_questify_state_v1";
const PAGE_SIZE = 5;

const QUEST_ACCOUNT_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>';

const settings = definePluginSettings({
    showServerListButton: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a Quests button below Home in the server rail",
        onChange: () => remountUiButtons(),
    },
    showAccountButton: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a Questify trophy button next to Mute in the account bar",
        onChange: () => remountUiButtons(),
    },
    showHeaderButton: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a Questify button in the channel header toolbar",
        onChange: () => remountUiButtons(),
    },
    hideClaimedInDiscord: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Hide claimed quests on Discord's built-in Quests page",
    },
    hideIgnoredInDiscord: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Hide ignored quests on Discord's built-in Quests page",
    },
    hideExpiredInDiscord: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Hide expired quests on Discord's built-in Quests page",
    },
    hiddenTerms: {
        type: OptionType.STRING,
        default: "",
        description: "Comma-separated keywords/prefixes to hide (e.g. game:valorant, pub:riot, orbs)",
    },
    notifyOnNewQuests: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a notification when new eligible quests arrive",
    },
    notifyOnQuestComplete: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Show a notification when an active or auto-completed quest finishes",
    },
    autoEnrollQuests: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Automatically enroll in new unclaimed video/play quests",
    },
    autoCompleteVideoQuests: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Automatically complete WATCH_VIDEO quests when discovered",
    },
    autoCompletePlayQuests: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Automatically run heartbeats for eligible PLAY / STREAM quests",
    },
    completeVideoQuestsQuicker: {
        type: OptionType.BOOLEAN,
        default: false,
        description: "Advance video quest progress faster (10s ticks every 1.5s)",
    },
    resumeInterruptedQuests: {
        type: OptionType.BOOLEAN,
        default: true,
        description: "Resume interrupted auto-completes when Discord restarts or reloads",
    },
    fetchIntervalMinutes: {
        type: OptionType.SLIDER,
        default: 30,
        markers: [0, 15, 30, 60, 120],
        stickToMarkers: false,
        description: "Minutes between background /quests/@me refreshes (0 = passive only)",
        onChange: (val) => {
            if (Number(val) > 0 && pluginActive && !pollingActive) {
                void pollLoop();
            }
        },
    },
});

let pluginActive = false;
let currentUserId: string | null = null;
let cachedQuests: RawQuest[] = [];
let lastFetchError: string | null = null;
let lastFetchedAt = 0;
let uiRemountedPostBoot = false;
let isInternalFetch = false;
let pollingActive = false;

let activeTab: QuestFilterTab = "UNCLAIMED";
let activeSort: QuestSortMode = "STATUS";
let currentPageIndex = 0;
let openQuestId: string | null = null;
let activePageHandle: Phoenix.PageHandle | null = null;

let serverButton: Phoenix.ButtonRemover | null = null;
let accountButton: Phoenix.ButtonRemover | null = null;
let headerButton: Phoenix.ButtonRemover | null = null;
let responseHookRemover: Phoenix.Remover | null = null;

const activeJobs = new Map<string, ActiveQuestJob>();
let state: PersistedQuestifyState = {
    seenIds: [],
    completedNotifiedIds: [],
    ignoredIds: [],
    resumeIds: [],
};

function loadState(): void {
    const saved = phoenix.storage.get<Partial<PersistedQuestifyState>>(STORAGE_KEY);
    state = {
        seenIds: Array.isArray(saved?.seenIds) ? saved.seenIds : [],
        completedNotifiedIds: Array.isArray(saved?.completedNotifiedIds) ? saved.completedNotifiedIds : [],
        ignoredIds: Array.isArray(saved?.ignoredIds) ? saved.ignoredIds : [],
        resumeIds: Array.isArray(saved?.resumeIds) ? saved.resumeIds : [],
    };
}

function saveState(): void {
    phoenix.storage.set(STORAGE_KEY, state);
}

function getIgnoredSet(): Set<string> {
    return new Set(state.ignoredIds);
}

function getUnclaimedCount(): number {
    const ignored = getIgnoredSet();
    return cachedQuests.filter((q) => getQuestStatus(q, ignored) === "UNCLAIMED").length;
}

function updateButtonLabels(): void {
    const unclaimed = getUnclaimedCount();
    const jobs = Array.from(activeJobs.values());
    const railLabel = formatServerButtonLabel(unclaimed, jobs);
    const tooltip =
        jobs.length > 0
            ? `Questify (${jobs.length} completing, ${unclaimed} unclaimed)`
            : `Questify (${unclaimed} unclaimed)`;

    serverButton?.update({ label: railLabel });
    accountButton?.update({ label: tooltip });
    headerButton?.update({ label: tooltip });
}

function unmountUiButtons(): void {
    serverButton?.();
    serverButton = null;
    accountButton?.();
    accountButton = null;
    headerButton?.();
    headerButton = null;
}

function remountUiButtons(): void {
    if (!pluginActive) return;
    unmountUiButtons();

    const unclaimed = getUnclaimedCount();
    const jobs = Array.from(activeJobs.values());
    const railLabel = formatServerButtonLabel(unclaimed, jobs);
    const tooltip = `Questify (${unclaimed} unclaimed)`;

    if (settings.store.showServerListButton && typeof phoenix.ui.addServerListButton === "function") {
        serverButton = phoenix.ui.addServerListButton({
            label: railLabel,
            onPress: () => {
                void openQuestDashboard(cachedQuests.length === 0);
            },
        });
    }

    if (settings.store.showAccountButton && typeof phoenix.ui.addAccountButton === "function") {
        accountButton = phoenix.ui.addAccountButton({
            label: tooltip,
            icon: QUEST_ACCOUNT_SVG,
            onPress: () => {
                void openQuestDashboard(cachedQuests.length === 0);
            },
        });
    }

    if (settings.store.showHeaderButton && typeof phoenix.ui.addHeaderButton === "function") {
        headerButton = phoenix.ui.addHeaderButton({
            label: tooltip,
            icon: "res://ic_mana_sparkles",
            priority: 10,
            onPress: () => {
                void openQuestDashboard(cachedQuests.length === 0);
            },
        });
    }
}

function mergeQuestList(nextQuests: RawQuest[]): void {
    const ignored = getIgnoredSet();
    const seenSet = new Set(state.seenIds);
    const completedSet = new Set(state.completedNotifiedIds);
    const newlySeen: RawQuest[] = [];
    const newlyCompleted: RawQuest[] = [];
    const isInitialSync = state.seenIds.length === 0;

    cachedQuests = nextQuests;
    lastFetchedAt = Date.now();
    lastFetchError = null;

    for (const q of nextQuests) {
        const status = getQuestStatus(q, ignored);
        if (!seenSet.has(q.id)) {
            seenSet.add(q.id);
            if (!isInitialSync && status === "UNCLAIMED") {
                newlySeen.push(q);
            }
        }
        if (q.user_status?.completed_at && !q.user_status?.claimed_at && !completedSet.has(q.id)) {
            completedSet.add(q.id);
            if (!isInitialSync) {
                newlyCompleted.push(q);
            }
        }
    }

    state.seenIds = Array.from(seenSet).slice(-500);
    state.completedNotifiedIds = Array.from(completedSet).slice(-500);
    saveState();

    if (settings.store.notifyOnNewQuests && newlySeen.length > 0) {
        const title = newlySeen.length === 1 ? "New Quest Available" : `${newlySeen.length} New Quests`;
        const body = newlySeen.map((q) => `${getQuestName(q)} (${getQuestRewardLabel(q)})`).slice(0, 3).join(", ");
        void Notifications.showNotification({
            title,
            body,
            onPress: () => void openQuestDashboard(false),
        });
    }

    if (settings.store.notifyOnQuestComplete && newlyCompleted.length > 0) {
        const title =
            newlyCompleted.length === 1 ? "Quest Ready to Claim" : `${newlyCompleted.length} Quests Ready to Claim`;
        const body = newlyCompleted.map((q) => getQuestName(q)).slice(0, 3).join(", ");
        void Notifications.showNotification({
            title,
            body,
            onPress: () => void openQuestDashboard(false),
        });
    }

    // Optional automatic handling
    for (const q of nextQuests) {
        if (getQuestStatus(q, ignored) !== "UNCLAIMED" || q.user_status?.completed_at) continue;
        const task = selectQuestTask(q);
        if (!task) continue;
        if (settings.store.autoEnrollQuests && !q.user_status?.enrolled_at && task.kind !== "none") {
            void enrollInQuest(q.id)
                .then((st) => {
                    if (st) updateCachedUserStatus(q.id, st);
                })
                .catch(() => {});
        }
        if (task.kind === "watch" && settings.store.autoCompleteVideoQuests) {
            startAutoComplete(q, false);
        } else if (task.kind === "heartbeat" && settings.store.autoCompletePlayQuests) {
            startAutoComplete(q, false);
        }
    }

    updateButtonLabels();
    if (activePageHandle) {
        renderCurrentModal();
    }
}

function updateCachedUserStatus(questId: string, status: RawQuestUserStatus): void {
    cachedQuests = cachedQuests.map((q) =>
        q.id === questId ? { ...q, user_status: { ...q.user_status, ...status } } : q
    );
    updateButtonLabels();
}

function syncResumeIds(): void {
    state.resumeIds = Array.from(activeJobs.keys());
    saveState();
}

function startAutoComplete(quest: RawQuest, notifyUser = true): boolean {
    if (activeJobs.has(quest.id)) {
        if (notifyUser) showToast(`Already running: ${getQuestName(quest)}`);
        return false;
    }

    const task = selectQuestTask(quest);
    if (!task || (task.kind !== "watch" && task.kind !== "heartbeat")) {
        if (notifyUser) showToast("This quest requires manual in-game/activity completion.");
        return false;
    }

    const job: ActiveQuestJob = {
        questId: quest.id,
        questName: getQuestName(quest),
        taskType: task.type,
        kind: task.kind,
        progress: getQuestStoredProgress(quest, task),
        target: task.target,
        status: "running",
        startedAt: Date.now(),
        cancelled: false,
    };

    activeJobs.set(quest.id, job);
    syncResumeIds();
    updateButtonLabels();
    if (activePageHandle) renderCurrentModal();

    if (notifyUser) {
        showToast(`Started completing: ${job.questName}`);
    }

    void runAutoCompleteJob(quest, job, {
        isActive: () => pluginActive,
        getUserId: () => currentUserId,
        isVideoFaster: () => settings.store.completeVideoQuestsQuicker,
        onProgress: () => {
            updateButtonLabels();
            if (activePageHandle && openQuestId === quest.id) {
                renderCurrentModal();
            }
        },
        onQuestUpdated: (qId, st) => {
            updateCachedUserStatus(qId, st);
        },
        onQuestCompleted: (completedQuest) => {
            if (settings.store.notifyOnQuestComplete) {
                void Notifications.showNotification({
                    title: "Quest Completed!",
                    body: `${getQuestName(completedQuest)} (${getQuestRewardLabel(completedQuest)}) is ready to claim.`,
                    onPress: () => {
                        openQuestId = completedQuest.id;
                        renderCurrentModal();
                    },
                });
            }
        },
    }).finally(() => {
        activeJobs.delete(quest.id);
        syncResumeIds();
        updateButtonLabels();
        if (activePageHandle) renderCurrentModal();
    });

    return true;
}

function stopAutoComplete(questId: string, notifyUser = true): boolean {
    const job = activeJobs.get(questId);
    if (!job) return false;
    job.cancelled = true;
    activeJobs.delete(questId);
    syncResumeIds();
    updateButtonLabels();
    if (notifyUser) showToast(`Stopped: ${job.questName}`);
    if (activePageHandle) renderCurrentModal();
    return true;
}

function stopAllJobs(notifyUser = true): number {
    const count = activeJobs.size;
    for (const job of activeJobs.values()) {
        job.cancelled = true;
    }
    activeJobs.clear();
    syncResumeIds();
    updateButtonLabels();
    if (notifyUser && count > 0) showToast(`Stopped ${count} quest job(s).`);
    if (activePageHandle) renderCurrentModal();
    return count;
}

function toggleIgnoreQuest(questId: string): boolean {
    const idx = state.ignoredIds.indexOf(questId);
    let nowIgnored: boolean;
    if (idx === -1) {
        state.ignoredIds.push(questId);
        nowIgnored = true;
    } else {
        state.ignoredIds.splice(idx, 1);
        nowIgnored = false;
    }
    saveState();
    updateButtonLabels();
    if (activePageHandle) renderCurrentModal();
    return nowIgnored;
}

async function refreshQuestsFromApi(silent = false): Promise<RawQuest[]> {
    try {
        isInternalFetch = true;
        const list = await fetchAllQuests();
        mergeQuestList(list);
        if (!silent) {
            showToast(`Loaded ${list.length} quest(s)`);
        }
        return list;
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastFetchError = msg;
        log.warn("Failed to fetch /quests/@me:", msg);
        if (!silent) {
            showToast(`Could not load quests: ${msg}`);
        }
        if (activePageHandle) renderCurrentModal();
        return cachedQuests;
    } finally {
        isInternalFetch = false;
    }
}

async function openQuestDashboard(refreshFirst = true): Promise<void> {
    openQuestId = null;
    if (refreshFirst) {
        renderCurrentModal("Fetching live quests from Discord...");
        await refreshQuestsFromApi(true);
    }
    renderCurrentModal();
}

function closeActivePage(): void {
    activePageHandle?.close();
    activePageHandle = null;
}

function renderCurrentModal(loadingNotice?: string): void {
    closeActivePage();
    if (!pluginActive) return;

    if (openQuestId) {
        const found = cachedQuests.find((q) => q.id === openQuestId);
        if (found) {
            activePageHandle = phoenix.ui.openPage(buildDetailPageSpec(found));
            return;
        }
        openQuestId = null;
    }

    activePageHandle = phoenix.ui.openPage(buildDashboardPageSpec(loadingNotice));
}

function formatQuestSummaryLine(quest: RawQuest): string {
    const ignored = getIgnoredSet();
    const status = getQuestStatus(quest, ignored);
    const task = selectQuestTask(quest);
    const job = activeJobs.get(quest.id);
    const prog = job ? job.progress : getQuestStoredProgress(quest, task);
    const target = job ? job.target : task?.target ?? 1;
    const pct = Math.min(100, Math.floor((prog / Math.max(1, target)) * 100));
    const stateTag = job
        ? `COMPLETING ${pct}%`
        : quest.user_status?.claimed_at
          ? "CLAIMED"
          : quest.user_status?.completed_at
            ? "READY TO CLAIM"
            : quest.user_status?.enrolled_at
              ? `ENROLLED (${pct}%)`
              : status;

    const kindHint = task
        ? `${formatTaskLabel(task.type)}${task.kind === "manual" ? " [Manual]" : ""}`
        : "Unknown Task";

    return [
        `${getQuestName(quest)}  [${stateTag}]`,
        `  Reward: ${getQuestRewardLabel(quest)} | Task: ${kindHint} (${formatDuration(prog)}/${formatDuration(target)})`,
        `  Publisher: ${getQuestPublisher(quest)} | Expires: ${formatShortDate(quest.config?.expires_at)} | ID: ${quest.id}`,
    ].join("\n");
}

function formatClockTime(ms: number): string {
    const d = new Date(ms);
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    const ss = String(d.getSeconds()).padStart(2, "0");
    return `${hh}:${mm}:${ss}`;
}

function buildDashboardPageSpec(loadingNotice?: string): { title: string; sections: Phoenix.PageSection[] } {
    const ignored = getIgnoredSet();
    const sorted = sortQuestList(cachedQuests, activeSort, ignored);
    const filtered = filterQuestsByTab(sorted, activeTab, ignored, activeJobs);

    const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
    if (currentPageIndex >= totalPages) currentPageIndex = totalPages - 1;
    if (currentPageIndex < 0) currentPageIndex = 0;

    const pageItems = filtered.slice(currentPageIndex * PAGE_SIZE, (currentPageIndex + 1) * PAGE_SIZE);
    const sections: Phoenix.PageSection[] = [];

    const unclaimedCount = cachedQuests.filter((q) => getQuestStatus(q, ignored) === "UNCLAIMED").length;
    const readyCount = cachedQuests.filter((q) => q.user_status?.completed_at && !q.user_status?.claimed_at).length;

    const overviewLines = [
        `Tab: ${activeTab} | Sort: ${activeSort} | Quests: ${filtered.length} shown (${cachedQuests.length} total, ${unclaimedCount} unclaimed, ${readyCount} ready to claim)`,
        `Active auto-completes: ${activeJobs.size}${lastFetchedAt ? ` | Last sync: ${formatClockTime(lastFetchedAt)}` : ""}`,
    ];
    if (loadingNotice) overviewLines.push(loadingNotice);
    if (lastFetchError) overviewLines.push(`Last API note: ${lastFetchError}`);

    sections.push({
        type: "text",
        title: "Overview",
        text: overviewLines.join("\n"),
    });

    if (activeJobs.size > 0) {
        const runningText = Array.from(activeJobs.values())
            .map((j) => {
                const pct = Math.min(100, Math.floor((j.progress / Math.max(1, j.target)) * 100));
                return `- ${j.questName}: ${pct}% (${formatDuration(j.progress)} / ${formatDuration(j.target)}) [${j.status}]`;
            })
            .join("\n");
        sections.push({
            type: "code",
            title: "Running Auto-Completes",
            text: runningText,
            monospace: true,
        });
    }

    sections.push({
        type: "buttons",
        title: "Filter & Controls",
        buttons: [
            {
                label: `Unclaimed (${unclaimedCount})`,
                onPress: () => {
                    activeTab = "UNCLAIMED";
                    currentPageIndex = 0;
                    renderCurrentModal();
                },
            },
            {
                label: `Active (${activeJobs.size})`,
                onPress: () => {
                    activeTab = "ACTIVE";
                    currentPageIndex = 0;
                    renderCurrentModal();
                },
            },
            {
                label: "Claimed",
                onPress: () => {
                    activeTab = "CLAIMED";
                    currentPageIndex = 0;
                    renderCurrentModal();
                },
            },
            {
                label: `Ignored (${ignored.size})`,
                onPress: () => {
                    activeTab = "IGNORED";
                    currentPageIndex = 0;
                    renderCurrentModal();
                },
            },
            {
                label: "All",
                onPress: () => {
                    activeTab = "ALL";
                    currentPageIndex = 0;
                    renderCurrentModal();
                },
            },
            {
                label: "Refresh",
                onPress: () => {
                    void refreshQuestsFromApi(false).then(() => renderCurrentModal());
                },
            },
            {
                label: `Sort: ${activeSort}`,
                onPress: () => {
                    const order: QuestSortMode[] = ["STATUS", "EXPIRING", "NEWEST"];
                    activeSort = order[(order.indexOf(activeSort) + 1) % order.length];
                    renderCurrentModal();
                },
            },
        ],
    });

    const batchButtons: Phoenix.PageButton[] = [
        {
            label: "Auto-Complete Video Quests",
            onPress: () => {
                let started = 0;
                for (const q of cachedQuests) {
                    if (getQuestStatus(q, ignored) !== "UNCLAIMED" || q.user_status?.completed_at) continue;
                    const t = selectQuestTask(q);
                    if (t?.kind === "watch" && startAutoComplete(q, false)) started++;
                }
                showToast(started > 0 ? `Started ${started} video quest(s).` : "No eligible video quests right now.");
                renderCurrentModal();
            },
        },
        {
            label: "Auto-Complete All Eligible",
            onPress: () => {
                let started = 0;
                for (const q of cachedQuests) {
                    if (getQuestStatus(q, ignored) !== "UNCLAIMED" || q.user_status?.completed_at) continue;
                    const t = selectQuestTask(q);
                    if (t && (t.kind === "watch" || t.kind === "heartbeat") && startAutoComplete(q, false)) {
                        started++;
                    }
                }
                showToast(started > 0 ? `Started ${started} eligible quest(s).` : "No eligible quests right now.");
                renderCurrentModal();
            },
        },
    ];
    if (activeJobs.size > 0) {
        batchButtons.push({
            label: `Stop All (${activeJobs.size})`,
            danger: true,
            onPress: () => {
                stopAllJobs(true);
            },
        });
    }
    batchButtons.push({
        label: "Close",
        onPress: () => closeActivePage(),
    });
    sections.push({
        type: "buttons",
        title: "Batch Actions",
        buttons: batchButtons,
    });

    if (pageItems.length === 0) {
        sections.push({
            type: "text",
            title: "Quests",
            text:
                cachedQuests.length === 0
                    ? "No quests loaded yet. Press Refresh once Discord finishes connecting, or run /quests after opening a channel."
                    : `No quests match the ${activeTab} filter.`,
        });
    } else {
        sections.push({
            type: "code",
            title: `Quests (Page ${currentPageIndex + 1} of ${totalPages})`,
            text: pageItems.map(formatQuestSummaryLine).join("\n\n"),
            monospace: true,
        });

        const questButtons: Phoenix.PageButton[] = pageItems.map((q) => ({
            label: getQuestName(q).slice(0, 32),
            onPress: () => {
                openQuestId = q.id;
                renderCurrentModal();
            },
        }));
        if (totalPages > 1) {
            questButtons.push(
                {
                    label: "< Prev Page",
                    onPress: () => {
                        currentPageIndex = (currentPageIndex - 1 + totalPages) % totalPages;
                        renderCurrentModal();
                    },
                },
                {
                    label: "Next Page >",
                    onPress: () => {
                        currentPageIndex = (currentPageIndex + 1) % totalPages;
                        renderCurrentModal();
                    },
                }
            );
        }
        sections.push({
            type: "buttons",
            title: "Inspect / Manage Quest",
            buttons: questButtons,
        });
    }

    return {
        title: "Equicord Questify",
        sections,
    };
}

function buildDetailPageSpec(quest: RawQuest): { title: string; sections: Phoenix.PageSection[] } {
    const ignored = getIgnoredSet();
    const status = getQuestStatus(quest, ignored);
    const task = selectQuestTask(quest);
    const job = activeJobs.get(quest.id);
    const prog = job ? job.progress : getQuestStoredProgress(quest, task);
    const target = job ? job.target : task?.target ?? 1;
    const pct = Math.min(100, Math.floor((prog / Math.max(1, target)) * 100));
    const isIgnored = ignored.has(quest.id);

    const detailLines = [
        `Name:       ${getQuestName(quest)}`,
        `Quest ID:   ${quest.id}`,
        `Publisher:  ${getQuestPublisher(quest)}`,
        `Reward:     ${getQuestRewardLabel(quest)}`,
        `Status:     ${status}${quest.user_status?.completed_at ? " (Completed!)" : quest.user_status?.enrolled_at ? " (Enrolled)" : " (Unenrolled)"}`,
        `Task:       ${task ? `${formatTaskLabel(task.type)} (${formatDuration(prog)} / ${formatDuration(target)} - ${pct}%)` : "None"}`,
        `Window:     ${formatShortDate(quest.config?.starts_at)} -> ${formatShortDate(quest.config?.expires_at)}`,
    ];
    if (task?.kind === "manual") {
        detailLines.push("Note:       In-game/Activity achievement quests cannot be auto-completed in QuickJS.");
    }
    if (job) {
        detailLines.push(`Runner:     ${job.status.toUpperCase()} (${job.kind})`);
    }

    const actions: Phoenix.PageButton[] = [];
    if (!quest.user_status?.enrolled_at && !quest.user_status?.claimed_at) {
        actions.push({
            label: "Enroll Quest",
            onPress: () => {
                void enrollInQuest(quest.id)
                    .then((st) => {
                        if (st) updateCachedUserStatus(quest.id, st);
                        showToast(`Enrolled in ${getQuestName(quest)}`);
                        renderCurrentModal();
                    })
                    .catch((e) => {
                        showToast(`Enroll failed: ${e instanceof Error ? e.message : String(e)}`);
                    });
            },
        });
    }

    if (job) {
        actions.push({
            label: "Stop Completing",
            danger: true,
            onPress: () => {
                stopAutoComplete(quest.id, true);
            },
        });
    } else if (!quest.user_status?.completed_at && !quest.user_status?.claimed_at && task && (task.kind === "watch" || task.kind === "heartbeat")) {
        actions.push({
            label: task.kind === "watch" ? "Auto-Complete Video" : "Start Play Heartbeat",
            onPress: () => {
                startAutoComplete(quest, true);
            },
        });
    }

    if (quest.user_status?.completed_at && !quest.user_status?.claimed_at) {
        actions.push({
            label: "Claim Reward",
            onPress: () => {
                void claimQuestReward(quest.id)
                    .then((st) => {
                        if (st) updateCachedUserStatus(quest.id, st);
                        showToast(`Claimed reward for ${getQuestName(quest)}!`);
                        renderCurrentModal();
                    })
                    .catch((e) => {
                        showToast(`Claim failed (try Discord Quests tab): ${e instanceof Error ? e.message : String(e)}`);
                    });
            },
        });
    }

    actions.push(
        {
            label: "Refresh Status",
            onPress: () => {
                void fetchQuest(quest.id).then((fresh) => {
                    if (fresh) {
                        cachedQuests = cachedQuests.map((q) => (q.id === fresh.id ? fresh : q));
                    }
                    renderCurrentModal();
                });
            },
        },
        {
            label: isIgnored ? "Unignore Quest" : "Ignore Quest",
            danger: !isIgnored,
            onPress: () => {
                const nowIgnored = toggleIgnoreQuest(quest.id);
                showToast(nowIgnored ? "Quest ignored" : "Quest unignored");
            },
        },
        {
            label: "Copy Quest ID",
            onPress: () => copyWithToast(quest.id, "Quest ID copied"),
        },
        {
            label: "< Back to Quests",
            onPress: () => {
                openQuestId = null;
                renderCurrentModal();
            },
        }
    );

    return {
        title: getQuestName(quest),
        sections: [
            {
                type: "code",
                title: "Quest Details",
                text: detailLines.join("\n"),
                monospace: true,
            },
            {
                type: "buttons",
                title: "Actions",
                buttons: actions,
            },
        ],
    };
}

function attachDiscordResponseFilter(): void {
    responseHookRemover?.();
    responseHookRemover = phoenix.discord.onResponse(
        { method: "GET", pathPrefix: "/quests/@me" },
        (res) => {
            if (isInternalFetch) return;
            try {
                if (res.status < 200 || res.status >= 300 || !res.body) return;
                const parsed = JSON.parse(res.body) as { quests?: RawQuest[]; [k: string]: unknown };
                if (!Array.isArray(parsed?.quests)) return;

                mergeQuestList(parsed.quests);

                const hideClaimed = settings.store.hideClaimedInDiscord;
                const hideIgnored = settings.store.hideIgnoredInDiscord;
                const hideExpired = settings.store.hideExpiredInDiscord;
                const terms = parseExcludedTerms(settings.store.hiddenTerms);

                if (hideClaimed || hideIgnored || hideExpired || terms.length > 0) {
                    const filtered = filterQuestsForResponse(parsed.quests, {
                        hideClaimed,
                        hideIgnored,
                        hideExpired,
                        ignoredIds: getIgnoredSet(),
                        hiddenTerms: terms,
                    });
                    if (filtered.length !== parsed.quests.length) {
                        parsed.quests = filtered;
                        return { body: JSON.stringify(parsed) };
                    }
                }
            } catch (err) {
                log.warn("Failed to inspect /quests/@me response:", err);
            }
        }
    );
}

async function pollLoop(): Promise<void> {
    if (pollingActive) return;
    pollingActive = true;
    try {
        while (pluginActive) {
            const mins = Math.max(0, Number(settings.store.fetchIntervalMinutes || 0));
            if (mins <= 0) return;
            let remaining = mins * 60_000;
            while (remaining > 0 && pluginActive) {
                const step = Math.min(remaining, 60_000);
                const t0 = Date.now();
                await sleep(step);
                if (Date.now() === t0) return;
                remaining -= step;
            }
            if (!pluginActive) return;
            await refreshQuestsFromApi(true);
        }
    } finally {
        pollingActive = false;
    }
}

async function runStartupSyncAndPoll(): Promise<void> {
    // Wait briefly so Discord finishes boot & HTTP transport initializes
    for (let attempt = 0; attempt < 5 && pluginActive; attempt++) {
        const delayMs = attempt === 0 ? 2500 : 6000;
        const before = Date.now();
        await sleep(delayMs);
        if (!pluginActive || Date.now() === before) return;

        if (!uiRemountedPostBoot) {
            uiRemountedPostBoot = true;
            remountUiButtons();
        }

        if (!currentUserId) {
            const me = await phoenix.discord.me().catch(() => null);
            if (me?.id) currentUserId = me.id;
        }

        try {
            isInternalFetch = true;
            const list = await fetchAllQuests();
            mergeQuestList(list);

            if (settings.store.resumeInterruptedQuests && state.resumeIds.length > 0) {
                const toResume = [...state.resumeIds];
                for (const qId of toResume) {
                    const found = list.find((q) => q.id === qId);
                    if (found && !found.user_status?.completed_at && !found.user_status?.claimed_at) {
                        startAutoComplete(found, false);
                    }
                }
            }
            break;
        } catch {
            // App may not have issued its first request yet; retry
        } finally {
            isInternalFetch = false;
        }
    }

    await pollLoop();
}

export default definePlugin({
    name: "EquicordQuestify",
    description:
        "Native Phoenix Questify dashboard, server/account buttons, quest filtering, notifications, and Video/Play/Stream completer",
    authors: [EquicordDevs.Etorix, EquicordDevs.Equicord],
    settings,
    start() {
        pluginActive = true;
        loadState();
        remountUiButtons();
        attachDiscordResponseFilter();

        void phoenix.discord
            .me()
            .then((me) => {
                if (me?.id) currentUserId = me.id;
            })
            .catch(() => {});

        phoenix.on(phoenix.gateway.ready, (ready) => {
            if (ready?.user?.id) currentUserId = ready.user.id;
            remountUiButtons();
        });

        void runStartupSyncAndPoll();
    },
    stop() {
        pluginActive = false;
        stopAllJobs(false);
        closeActivePage();
        responseHookRemover?.();
        responseHookRemover = null;
        unmountUiButtons();
    },
    commands: [
        {
            name: "quests",
            description: "Open the native Questify dashboard (or filter: unclaimed, claimed, ignored, active, all)",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "filter",
                    description: "Optional filter tab (unclaimed, active, claimed, ignored, expired, all)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false,
                },
            ],
            async execute(args, _ctx) {
                const rawFilter = String(findOption(args, "filter", "")).trim().toUpperCase();
                if (
                    rawFilter === "ALL" ||
                    rawFilter === "UNCLAIMED" ||
                    rawFilter === "ACTIVE" ||
                    rawFilter === "CLAIMED" ||
                    rawFilter === "IGNORED" ||
                    rawFilter === "EXPIRED"
                ) {
                    activeTab = rawFilter;
                }
                await openQuestDashboard(true);
            },
        },
        {
            name: "quest-enroll",
            description: "Enroll in a Discord Quest by quest ID",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "quest_id",
                    description: "Quest ID to enroll in",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            async execute(args, ctx) {
                const questId = String(findOption(args, "quest_id", "")).trim();
                if (!questId) {
                    sendBotMessage(ctx.channel.id, { content: "Provide a quest ID." });
                    return;
                }
                try {
                    const status = await enrollInQuest(questId);
                    if (status) updateCachedUserStatus(questId, status);
                    sendBotMessage(ctx.channel.id, { content: `Enrolled in quest \`${questId}\`.` });
                } catch (err) {
                    sendBotMessage(ctx.channel.id, {
                        content: `Failed to enroll: ${err instanceof Error ? err.message : String(err)}`,
                    });
                }
            },
        },
        {
            name: "quest-complete",
            description: "Start auto-completing eligible quests (or a specific quest_id)",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "quest_id",
                    description: "Specific quest ID (omit to start all eligible unclaimed quests)",
                    type: ApplicationCommandOptionType.STRING,
                    required: false,
                },
            ],
            async execute(args, ctx) {
                if (cachedQuests.length === 0) {
                    await refreshQuestsFromApi(true);
                }
                const questId = String(findOption(args, "quest_id", "")).trim();
                if (questId) {
                    const target = cachedQuests.find((q) => q.id === questId) ?? (await fetchQuest(questId));
                    if (!target) {
                        sendBotMessage(ctx.channel.id, { content: `Quest \`${questId}\` not found.` });
                        return;
                    }
                    const started = startAutoComplete(target, true);
                    sendBotMessage(ctx.channel.id, {
                        content: started
                            ? `Started auto-completing **${getQuestName(target)}**.`
                            : `Could not auto-complete **${getQuestName(target)}** (already running or manual task).`,
                    });
                    return;
                }

                const ignored = getIgnoredSet();
                let count = 0;
                for (const q of cachedQuests) {
                    if (getQuestStatus(q, ignored) !== "UNCLAIMED" || q.user_status?.completed_at) continue;
                    const t = selectQuestTask(q);
                    if (t && (t.kind === "watch" || t.kind === "heartbeat") && startAutoComplete(q, false)) {
                        count++;
                    }
                }
                sendBotMessage(ctx.channel.id, {
                    content:
                        count > 0
                            ? `Started auto-completing **${count}** eligible quest(s). Use \`/quests active\` to monitor progress.`
                            : "No eligible video/play/stream quests found to start.",
                });
            },
        },
        {
            name: "quest-stop",
            description: "Stop running Questify auto-completes (all, or by quest_id)",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "quest_id",
                    description: "Optional quest ID to stop",
                    type: ApplicationCommandOptionType.STRING,
                    required: false,
                },
            ],
            execute(args, ctx) {
                const questId = String(findOption(args, "quest_id", "")).trim();
                if (questId) {
                    const ok = stopAutoComplete(questId, true);
                    sendBotMessage(ctx.channel.id, {
                        content: ok ? `Stopped quest \`${questId}\`.` : `Quest \`${questId}\` is not running.`,
                    });
                    return;
                }
                const stopped = stopAllJobs(true);
                sendBotMessage(ctx.channel.id, {
                    content: stopped > 0 ? `Stopped **${stopped}** quest job(s).` : "No active quest jobs running.",
                });
            },
        },
        {
            name: "quest-ignore",
            description: "Ignore or unignore a quest ID",
            inputType: ApplicationCommandInputType.BOT,
            options: [
                {
                    name: "quest_id",
                    description: "Quest ID to toggle ignore",
                    type: ApplicationCommandOptionType.STRING,
                    required: true,
                },
            ],
            execute(args, ctx) {
                const questId = String(findOption(args, "quest_id", "")).trim();
                if (!questId) {
                    sendBotMessage(ctx.channel.id, { content: "Provide a quest ID." });
                    return;
                }
                const nowIgnored = toggleIgnoreQuest(questId);
                sendBotMessage(ctx.channel.id, {
                    content: nowIgnored
                        ? `Ignored quest \`${questId}\`.`
                        : `Removed ignore from quest \`${questId}\`.`,
                });
            },
        },
    ],
});
