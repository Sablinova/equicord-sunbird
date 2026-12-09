export type QuestTaskTypeName =
    | "WATCH_VIDEO"
    | "WATCH_VIDEO_ON_MOBILE"
    | "PLAY_ON_DESKTOP"
    | "PLAY_ON_DESKTOP_V2"
    | "STREAM_ON_DESKTOP"
    | "PLAY_ACTIVITY"
    | "PLAY_ON_PLAYSTATION"
    | "PLAY_ON_XBOX"
    | "ACHIEVEMENT_IN_ACTIVITY"
    | "ACHIEVEMENT_IN_GAME"
    | string;

export interface RawQuestTask {
    type?: QuestTaskTypeName;
    event_name?: QuestTaskTypeName;
    target?: number;
    applications?: Array<{ id: string }>;
}

export interface RawQuestReward {
    type?: number;
    sku_id?: string;
    orb_quantity?: number | null;
    messages?: {
        name?: string;
        name_with_article?: string;
    };
}

export interface RawQuestTaskProgress {
    event_name?: QuestTaskTypeName;
    value?: number;
    updated_at?: string | null;
    heartbeat?: { last_beat_at?: string | null } | null;
}

export interface RawQuestUserStatus {
    user_id?: string;
    quest_id?: string;
    enrolled_at?: string | null;
    completed_at?: string | null;
    claimed_at?: string | null;
    claimed_tier?: number | null;
    progress?: Record<string, RawQuestTaskProgress>;
}

export interface RawQuestConfig {
    id?: string;
    config_version?: number;
    starts_at?: string;
    expires_at?: string;
    application?: { id?: string; name?: string };
    messages?: {
        quest_name?: string;
        game_title?: string;
        game_publisher?: string;
    };
    task_config?: {
        join_operator?: string;
        tasks?: Record<string, RawQuestTask>;
    };
    task_config_v2?: {
        join_operator?: string;
        tasks?: Record<string, RawQuestTask>;
    };
    rewards_config?: {
        rewards?: RawQuestReward[];
    };
}

export interface RawQuest {
    id: string;
    config: RawQuestConfig;
    user_status?: RawQuestUserStatus | null;
}

export type QuestStatusKind = "UNCLAIMED" | "CLAIMED" | "IGNORED" | "EXPIRED";
export type QuestFilterTab = "ALL" | "UNCLAIMED" | "ACTIVE" | "CLAIMED" | "IGNORED" | "EXPIRED";
export type QuestSortMode = "STATUS" | "EXPIRING" | "NEWEST";
export type AutoCompleteKind = "watch" | "heartbeat" | "manual" | "none";

export interface SelectedQuestTask {
    type: QuestTaskTypeName;
    target: number;
    kind: AutoCompleteKind;
    applicationId?: string;
}

export interface ActiveQuestJob {
    questId: string;
    questName: string;
    taskType: QuestTaskTypeName;
    kind: "watch" | "heartbeat";
    progress: number;
    target: number;
    status: "enrolling" | "running";
    startedAt: number;
    cancelled: boolean;
}

export interface PersistedQuestifyState {
    seenIds: string[];
    completedNotifiedIds: string[];
    ignoredIds: string[];
    resumeIds: string[];
}
