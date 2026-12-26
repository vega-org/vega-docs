export type IconType = "preset" | "url" | "gravatar";

export interface ProfileIconDisplay {
  iconType: IconType;
  presetId: string | null;
  url: string | null;
  gravatarUrl: string | null;
  fallbackPresetId: string;
}

export interface ProfileData {
  id: string;
  displayName: string;
  iconType?: IconType;
  iconValue?: string | null;
  icon: ProfileIconDisplay;
  restricted: boolean;
  revision: number;
  createdAt: number;
}

export interface AccountIdentity {
  issuer: string;
  method: string;
  verifiedEmail: string | null;
  linkedAt: number;
}

export interface EffectiveQuotas {
  maxBytes: number;
  maxHistory: number;
  maxCollections: number;
  maxDevices: number;
}

export interface AccountUsage {
  bytes: number;
  historyCount: number;
  collectionCount: number;
  activeDeviceCount: number;
}

export interface MeResponse {
  account: {
    id: string;
    username: string;
    primaryProfileId: string;
    state: string;
    createdAt: number;
  };
  verifiedEmail: string | null;
  twoFactorEnabled: boolean;
  primaryProfile: ProfileData;
  identities: AccountIdentity[];
  quotas: EffectiveQuotas;
  usage: AccountUsage;
}

export interface ServerMeta {
  serverId: string;
  apiVersion: number;
  minClientVersion: string;
  features: {
    multiProfile: boolean;
    sealedSync: boolean;
    googleOAuth: boolean;
    appleOAuth: boolean;
    qrLogin: boolean;
    liveSync: boolean;
  };
  categories: string[];
  presetIconIds: string[];
}

export interface DeviceItem {
  id: string;
  name: string;
  platform: string;
  lastSeenAt: number;
  revokedAt: number | null;
  current: boolean;
}

export interface SessionItem {
  id: string;
  kind: "device" | "web";
  deviceId: string | null;
  deviceName: string;
  platform: string;
  createdAt: number;
  expiresAt: number;
  revokedAt: number | null;
  current: boolean;
}

export interface LoginEvent {
  id: string;
  deviceId: string | null;
  event: string;
  occurredAt: number;
}

export interface SyncCategorySummary {
  category: string;
  initialized: boolean;
  generation: number;
  head: number;
  cursorFloor: number;
  encoding: "json" | "sealed";
  recordCount: number;
  device: {
    enabled: boolean;
    generation: number;
    cursor: number;
    lastSuccessAt: number | null;
  };
}

export interface SyncSummary {
  profileId: string;
  categories: SyncCategorySummary[];
  quotas: EffectiveQuotas;
  usage: AccountUsage;
}

export interface SyncRecordItem {
  kind: string;
  recordId: string;
  revision: number;
  schemaVersion: number;
  titleId: string | null;
  episodeId: string | null;
  payload: Record<string, unknown> | null;
  sealedBase64: string | null;
  deleted: boolean;
  updatedAt: number;
  media?: {
    title: string;
    kind: "movie" | "series";
    releaseYear: number | null;
  } | null;
  feedback?: {
    watchStatus: "watching" | "watched" | null;
    personalRating: number | null;
  } | null;
}

export interface PushOpOutcome {
  opId: string;
  category: string;
  kind: string;
  recordId: string;
  status: string;
  generation?: number;
  revision?: number;
  replayed?: boolean;
  current?: {
    revision: number;
    deleted: boolean;
    titleId: string | null;
    episodeId: string | null;
    payload: Record<string, unknown> | null;
    updatedAt: number;
  } | null;
}

export interface ActivityEntry {
  id: string;
  entryKind: "viewing" | "mark";
  markAction?: "watched" | "unwatched";
  status: "completed" | "in_progress" | "rewatched" | "marked";
  titleId: string;
  title: string | null;
  mediaKind: "movie" | "series" | null;
  releaseYear: number | null;
  episodeId: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  episodeLabel: string | null;
  atMs: number;
  completedAtMs: number | null;
  localDate: string;
  playedMs: number;
  isRewatch: boolean;
}

export interface ActivityTimelineResponse {
  timeZone: string;
  historySyncedThroughMs: number | null;
  total: number;
  items: ActivityEntry[];
}

export interface ActivityBucket {
  watchMs: number;
  completions: number;
  rewatches: number;
}

export interface ActivityStatsResponse {
  timeZone: string;
  historySyncedThroughMs: number | null;
  uniqueMoviesCompleted: number;
  uniqueEpisodesCompleted: number;
  uniqueSeriesWatched: number;
  totalCompletions: number;
  repeatCompletions: number;
  activeDays: number;
  totalWatchMs: number;
  movieWatchMs: number;
  episodeWatchMs: number;
  daily: Array<ActivityBucket & { date: string }>;
  weekly: Array<ActivityBucket & { week: string }>;
  monthly: Array<ActivityBucket & { month: string }>;
}

export interface TitleActivityResponse {
  title: {
    id: string;
    kind: "movie" | "series";
    title: string;
    releaseYear: number | null;
  };
  timeZone: string;
  firstWatchMs: number | null;
  lastWatchMs: number | null;
  totalWatchMs: number;
  viewings: Array<{
    viewingId: string;
    episodeId: string | null;
    atMs: number;
    completedAtMs: number | null;
    localDate: string;
    playedMs: number;
    isRewatch: boolean;
  }>;
  episodes: Array<{
    episodeId: string;
    seasonNumber: number | null;
    episodeNumber: number | null;
    label: string | null;
    watchDates: string[];
    completionCount: number;
    playedMs: number;
  }>;
}
