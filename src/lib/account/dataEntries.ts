import type { SyncRecordItem } from "./types";

export type Entry = SyncRecordItem & {
  related?: SyncRecordItem[];
  collections?: string[];
  progress?: number;
  playedMs?: number;
};

export function groupEntries(category: string, records: SyncRecordItem[]): Entry[] {
  const groups = new Map<string, SyncRecordItem[]>();
  const collections = new Map<string, string>([["watchlist", "Watchlist"]]);
  for (const r of records) {
    if (r.kind === "collection") collections.set(r.recordId, String(r.payload?.name || "Collection"));
    const key = category === "library" && ["membership", "item"].includes(r.kind) && r.titleId
      ? "title:" + r.titleId
      : category === "progress" && r.titleId ? "title:" + r.titleId
      : category === "history" && r.kind === "segment" && r.payload?.viewingId
      ? "viewing:" + r.payload.viewingId : r.kind + ":" + r.recordId;
    const group = groups.get(key) ?? [];
    group.push(r);
    groups.set(key, group);
  }
  return Array.from(groups.values(), group => {
    const main = group.find(r => ["item", "resume", "viewing"].includes(r.kind)) ?? group[0];
    const row: Entry = {...main, related: group.filter(r => r !== main)};
    if (category === "library") {
      row.collections = [...new Set(group.filter(r => r.kind === "membership")
        .map(r => collections.get(String(r.payload?.containerId)) || "Collection"))];
    }
    if (category === "history") {
      row.playedMs = group.reduce((total,r) => total + Number(r.payload?.playedMs || 0), 0);
    }
    if (category === "progress") {
      const cp = main.kind === "checkpoint" ? main : group.find(r =>
        r.kind === "checkpoint" && r.recordId === main.payload?.checkpointId);
      if (Number(cp?.payload?.durationMs) > 0) {
        row.progress = Math.min(100, Math.round(100 * Number(cp?.payload?.positionMs || 0) / Number(cp?.payload?.durationMs)));
      }
    }
    return row;
  });
}

export function entryDetails(row: Entry) {
  const p = row.payload ?? {};
  const card = (p.card ?? {}) as Record<string, unknown>;
  const kind = row.media?.kind || p.kind;
  const type = kind === "series" ? "Series" : kind === "movie" ? "Movie" : "";
  const title = String(card.title || p.title || row.media?.title || p.name || p.key || p.displayName ||
    (row.kind === "order" ? "Display order" : "Untitled")).replace(/([a-z])([A-Z])/g, row.kind === "preference" ? "$1 $2" : "$&");
  const season = card.seasonNumber ?? p.seasonNumber;
  const episode = card.episodeNumber ?? p.episodeNumber;
  const details = [row.kind === "collection" ? "Collection" : type, row.media?.releaseYear || p.year,
    season != null ? "S" + season : card.seasonTitle, episode != null ? "E" + episode : "",
    card.episodeName || p.episodeName, card.provider || p.providerRef,
    row.feedback?.watchStatus === "watched" ? "Watched" : row.feedback?.watchStatus === "watching" ? "Watching" : "",
    row.playedMs ? Math.max(1, Math.round(row.playedMs / 60000)) + " min watched" : "",
    row.progress != null ? row.progress + "% watched" : "",
    typeof p.value === "boolean" ? (p.value ? "On" : "Off") : p.value,
  ].filter(v => v != null && v !== "").join(" · ");
  return {title, details, poster: String(card.poster || p.poster || ""),
    date: Number(p.addedAtMs || p.atMs || p.updatedAtMs || row.updatedAt)};
}
