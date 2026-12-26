import { activityBounds } from "../activityDates";
import { apiJson, escapeHtml, formatDateTime, formatDuration, showNotice } from "../clientApi";
import type { ActivityStatsResponse, ActivityTimelineResponse, TitleActivityResponse } from "../types";

export function initActivityView(): void {
  const root = document.getElementById("activity-root");
  if (!root) return;
  const profileId = root.dataset.profileId || "";

  const rangeSelect = document.getElementById("act-range") as HTMLSelectElement;
  const customWrap = document.getElementById("act-custom-dates");
  const fromInput = document.getElementById("act-from") as HTMLInputElement;
  const toInput = document.getElementById("act-to") as HTMLInputElement;
  const kindSelect = document.getElementById("act-kind") as HTMLSelectElement;
  const statusSelect = document.getElementById("act-status") as HTMLSelectElement;
  const tzInput = document.getElementById("act-tz") as HTMLInputElement;
  const searchInput = document.getElementById("act-search") as HTMLInputElement;
  const trendModeBtns = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-trend-mode]"));
  const calPrev = document.getElementById("cal-prev");
  const calNext = document.getElementById("cal-next");
  const clearDayBtn = document.getElementById("cal-clear-day");
  const notice = document.getElementById("activity-notice");

  const detectedTz = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  if (tzInput && !tzInput.value) tzInput.value = detectedTz;

  let trendMode: "daily" | "weekly" | "monthly" = "daily";
  let selectedDay: string | null = null;
  let lastStats: ActivityStatsResponse | null = null;
  let lastTimeline: ActivityTimelineResponse | null = null;
  const nowDate = new Date();
  let calYear = nowDate.getFullYear();
  let calMonth = nowDate.getMonth();

  function renderSummary(stats: ActivityStatsResponse): void {
    const map: Record<string, string> = {
      "kpi-movies": String(stats.uniqueMoviesCompleted),
      "kpi-episodes": String(stats.uniqueEpisodesCompleted),
      "kpi-series": String(stats.uniqueSeriesWatched),
      "kpi-completions": String(stats.totalCompletions),
      "kpi-rewatches": String(stats.repeatCompletions),
      "kpi-days": String(stats.activeDays),
      "kpi-watch-time": formatDuration(stats.totalWatchMs),
      "kpi-watch-split": `Movies ${formatDuration(stats.movieWatchMs)} · Episodes ${formatDuration(stats.episodeWatchMs)}`,
    };
    for (const [id, text] of Object.entries(map)) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }

    const syncedEl = document.getElementById("act-synced-through");
    if (syncedEl) {
      syncedEl.textContent = stats.historySyncedThroughMs
        ? `History synced through ${formatDateTime(stats.historySyncedThroughMs, stats.timeZone)}`
        : "No watch history synced yet. Gaps appear when Watch history sync is turned off.";
    }
  }

  function renderCalendar(stats: ActivityStatsResponse): void {
    const grid = document.getElementById("act-calendar-grid");
    const label = document.getElementById("cal-month-label");
    if (!grid || !label) return;

    const monthDate = new Date(Date.UTC(calYear, calMonth, 1));
    label.textContent = new Intl.DateTimeFormat(undefined, {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(monthDate);

    const byDate = new Map(stats.daily.map((d) => [d.date, d]));
    const firstWeekday = monthDate.getUTCDay();
    const daysInMonth = new Date(Date.UTC(calYear, calMonth + 1, 0)).getUTCDate();
    const cells: string[] = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(`<div class="h-10"></div>`);
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${calYear}-${String(calMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const bucket = byDate.get(key);
      const isSelected = selectedDay === key;
      const intensity = !bucket
        ? "bg-white/[0.035] text-[#787370]"
        : bucket.watchMs >= 7200_000 || bucket.completions >= 3
          ? "bg-[#ff8f70] text-[#1f0802] font-bold"
          : bucket.watchMs >= 1800_000 || bucket.completions >= 1
            ? "bg-[#ff8f70]/45 text-white font-semibold"
            : "bg-[#ff8f70]/20 text-[#f3f1f0]";

      cells.push(
        `<button type="button" data-cal-day="${key}" title="${key}${bucket ? ` · ${formatDuration(bucket.watchMs)} · ${bucket.completions} completed` : ""}" class="acct-tnum flex h-9 flex-col items-center justify-center rounded-md text-xs transition hover:ring-1 hover:ring-[#ff8f70] ${intensity} ${isSelected ? "ring-2 ring-white" : ""}">${day}</button>`,
      );
    }

    grid.innerHTML = cells.join("");
    grid.querySelectorAll<HTMLButtonElement>("[data-cal-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const picked = btn.dataset.calDay || null;
        selectedDay = selectedDay === picked ? null : picked;
        clearDayBtn?.classList.toggle("hidden", !selectedDay);
        void load();
      });
    });
  }

  function renderTrends(stats: ActivityStatsResponse): void {
    const chartEl = document.getElementById("act-trend-chart");
    const tableBody = document.getElementById("act-trend-table");
    if (!chartEl || !tableBody) return;

    const rows =
      trendMode === "daily"
        ? stats.daily.map((d) => ({
            key: d.date,
            watchMs: d.watchMs,
            completions: d.completions,
            rewatches: d.rewatches,
          }))
        : trendMode === "weekly"
          ? stats.weekly.map((w) => ({
              key: w.week,
              watchMs: w.watchMs,
              completions: w.completions,
              rewatches: w.rewatches,
            }))
          : stats.monthly.map((m) => ({
              key: m.month,
              watchMs: m.watchMs,
              completions: m.completions,
              rewatches: m.rewatches,
            }));

    if (rows.length === 0) {
      chartEl.innerHTML = `<p class="text-sm text-vega-muted">No viewing data in this range.</p>`;
      tableBody.innerHTML = `<tr><td colspan="4" class="px-3 py-4 text-center text-sm text-vega-muted">No buckets to display.</td></tr>`;
      return;
    }

    const maxMs = Math.max(1, ...rows.map((r) => r.watchMs));
    chartEl.innerHTML = rows
      .slice(-24)
      .map((row) => {
        const pct = Math.max(4, Math.round((row.watchMs / maxMs) * 100));
        return `
          <div class="flex flex-1 flex-col items-center gap-1 min-w-[24px]">
            <div class="flex h-28 w-full items-end">
              <div class="w-full rounded-t-md bg-vega-accent/80" style="height:${pct}%" title="${escapeHtml(row.key)}: ${formatDuration(row.watchMs)} (${row.completions} completed)"></div>
            </div>
            <span class="max-w-full truncate text-[9px] text-vega-muted">${escapeHtml(row.key.slice(-5))}</span>
          </div>`;
      })
      .join("");

    tableBody.innerHTML = rows
      .map(
        (row) => `
          <tr class="border-t border-white/8 text-xs">
            <td class="px-3 py-2 font-mono text-white">${escapeHtml(row.key)}</td>
            <td class="px-3 py-2 text-vega-muted">${formatDuration(row.watchMs)}</td>
            <td class="px-3 py-2 text-white">${row.completions}</td>
            <td class="px-3 py-2 text-vega-muted">${row.rewatches}</td>
          </tr>`,
      )
      .join("");
  }

  function renderTimeline(timeline: ActivityTimelineResponse): void {
    const container = document.getElementById("act-timeline");
    if (!container) return;

    const query = (searchInput?.value || "").trim().toLowerCase();
    const filtered = timeline.items.filter((item) => {
      if (selectedDay && item.localDate !== selectedDay) return false;
      if (query && !(item.title || item.titleId).toLowerCase().includes(query)) return false;
      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = `<div class="px-5 py-10 text-center text-sm text-[#9e9996]">No matching viewing entries found.</div>`;
      return;
    }

    const groups = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const list = groups.get(item.localDate) || [];
      list.push(item);
      groups.set(item.localDate, list);
    }

    container.innerHTML = Array.from(groups.entries())
      .map(
        ([date, items]) => `
          <div>
            <div class="acct-tnum border-b border-white/[0.06] bg-[#141313] px-5 py-2 text-xs font-semibold text-[#9e9996]">${escapeHtml(date)}</div>
            <div class="acct-list">
              ${items
                .map((item) => {
                  const epText =
                    item.episodeId && (item.seasonNumber != null || item.episodeNumber != null)
                      ? ` · S${String(item.seasonNumber ?? 0).padStart(2, "0")}E${String(item.episodeNumber ?? 0).padStart(2, "0")}${item.episodeLabel ? ` — ${item.episodeLabel}` : ""}`
                      : "";
                  const badgeTone =
                    item.status === "rewatched"
                      ? "acct-badge-accent"
                      : item.status === "completed"
                        ? "acct-badge-ok"
                        : item.status === "marked"
                          ? ""
                          : "acct-badge-warn";
                  const statusLabel =
                    item.status === "marked"
                      ? `Marked ${item.markAction ?? "watched"}`
                      : item.status.replace("_", " ");
                  return `
                    <button type="button" data-title-detail="${escapeHtml(item.titleId)}" class="acct-row flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left">
                      <div class="min-w-0">
                        <div class="truncate text-sm font-semibold text-white">${escapeHtml(item.title || item.titleId)}${item.releaseYear ? ` <span class="acct-tnum font-normal text-[#787370]">(${item.releaseYear})</span>` : ""}<span class="acct-tnum font-normal text-[#9e9996]">${escapeHtml(epText)}</span></div>
                        <div class="acct-tnum mt-0.5 text-xs text-[#787370]">${escapeHtml(formatDateTime(item.completedAtMs ?? item.atMs, timeline.timeZone))} · ${item.entryKind === "mark" ? "No measured watch time" : formatDuration(item.playedMs)}</div>
                      </div>
                      <span class="acct-badge shrink-0 capitalize ${badgeTone}">${escapeHtml(statusLabel)}</span>
                    </button>`;
                })
                .join("")}
            </div>
          </div>`,
      )
      .join("");

    container.querySelectorAll<HTMLButtonElement>("[data-title-detail]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.titleDetail) void openTitleDetails(btn.dataset.titleDetail);
      });
    });
  }

  async function openTitleDetails(titleId: string): Promise<void> {
    const panel = document.getElementById("act-title-detail");
    const body = document.getElementById("act-title-detail-body");
    if (!panel || !body) return;
    panel.classList.remove("hidden");
    panel.classList.add("flex");
    body.innerHTML = `<div class="space-y-3"><div class="vega-skeleton h-5 w-48 rounded"></div><div class="vega-skeleton h-4 w-32 rounded"></div></div>`;
    try {
      const tz = tzInput.value.trim() || detectedTz;
      const details = await apiJson<TitleActivityResponse>(
        `/profiles/${encodeURIComponent(profileId)}/activity/titles/${encodeURIComponent(titleId)}?tz=${encodeURIComponent(tz)}`,
      );
      const episodesHtml = details.episodes.length
        ? `<div class="space-y-2">
            <h4 class="text-xs font-bold uppercase tracking-wider text-vega-muted">Episodes</h4>
            ${details.episodes
              .map(
                (ep) => `
                  <div class="rounded-lg border border-white/10 bg-black/25 px-3 py-2 text-xs">
                    <div class="font-bold text-white">S${String(ep.seasonNumber ?? 0).padStart(2, "0")}E${String(ep.episodeNumber ?? 0).padStart(2, "0")}${ep.label ? ` · ${escapeHtml(ep.label)}` : ""}</div>
                    <div class="text-vega-muted">${ep.completionCount} completion(s) · ${formatDuration(ep.playedMs)} · Dates: ${escapeHtml(ep.watchDates.join(", "))}</div>
                  </div>`,
              )
              .join("")}
          </div>`
        : "";

      body.innerHTML = `
        <div class="space-y-4">
          <div>
            <h3 class="font-headline text-xl font-black text-white">${escapeHtml(details.title.title)}${details.title.releaseYear ? ` (${details.title.releaseYear})` : ""}</h3>
            <p class="mt-1 text-xs text-vega-muted capitalize">${escapeHtml(details.title.kind)} · Total measured time: ${formatDuration(details.totalWatchMs)}</p>
          </div>
          <div class="grid grid-cols-2 gap-3 text-xs">
            <div class="rounded-lg border border-white/10 bg-black/25 p-3">
              <div class="text-vega-muted">First watched</div>
              <div class="mt-0.5 font-semibold text-white">${details.firstWatchMs ? escapeHtml(formatDateTime(details.firstWatchMs, details.timeZone)) : "Unknown"}</div>
            </div>
            <div class="rounded-lg border border-white/10 bg-black/25 p-3">
              <div class="text-vega-muted">Last watched</div>
              <div class="mt-0.5 font-semibold text-white">${details.lastWatchMs ? escapeHtml(formatDateTime(details.lastWatchMs, details.timeZone)) : "Unknown"}</div>
            </div>
          </div>
          <div class="space-y-1.5">
            <h4 class="text-xs font-bold uppercase tracking-wider text-vega-muted">All viewings (${details.viewings.length})</h4>
            ${details.viewings
              .map(
                (v) => `
                  <div class="flex items-center justify-between rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs">
                    <span class="text-white">${escapeHtml(v.localDate)}${v.isRewatch ? " (rewatch)" : ""}</span>
                    <span class="text-vega-muted">${formatDuration(v.playedMs)}</span>
                  </div>`,
              )
              .join("")}
          </div>
          ${episodesHtml}
        </div>`;
    } catch (err) {
      body.innerHTML = `<p class="text-sm text-red-200">${escapeHtml(err instanceof Error ? err.message : "Could not load title details.")}</p>`;
    }
  }

  const more = document.getElementById("act-more") as HTMLButtonElement;
  let requestId = 0;
  async function load(append = false): Promise<void> {
    const request = ++requestId;
    more.disabled = true;
    if (notice) notice.classList.add("hidden");
    try {
      const tz = tzInput.value.trim() || detectedTz;
      const { fromMs, toMs } = activityBounds(
        tz,
        rangeSelect.value,
        selectedDay,
        fromInput.value,
        toInput.value,
      );
      const q = new URLSearchParams({
        tz,
        kind: kindSelect.value,
        status: statusSelect.value,
        limit: "200",
      });
      if (fromMs !== undefined && Number.isFinite(fromMs)) q.set("fromMs", String(Math.floor(fromMs)));
      if (toMs !== undefined && Number.isFinite(toMs)) q.set("toMs", String(Math.floor(toMs)));

      const statsQuery = q.toString();
      q.set("q", searchInput.value.trim());
      if (append && lastTimeline) q.set("offset", String(lastTimeline.items.length));
      const [stats, timeline] = await Promise.all([
        append && lastStats
          ? lastStats
          : apiJson<ActivityStatsResponse>(
              `/profiles/${encodeURIComponent(profileId)}/activity/stats?${statsQuery}`,
            ),
        apiJson<ActivityTimelineResponse>(
          `/profiles/${encodeURIComponent(profileId)}/activity?${q.toString()}`,
        ),
      ]);
      if (request !== requestId) return;
      if (append && lastTimeline) timeline.items = [...lastTimeline.items, ...timeline.items];
      more.hidden = timeline.items.length >= timeline.total;
      lastStats = stats;
      lastTimeline = timeline;
      renderSummary(stats);
      renderCalendar(stats);
      renderTrends(stats);
      renderTimeline(timeline);
    } catch (err) {
      if (request !== requestId) return;
      more.hidden = true;
      showNotice(notice, err instanceof Error ? err.message : "Failed to load activity.", "error");
    } finally {
      if (request === requestId) more.disabled = false;
    }
  }
  more.addEventListener("click", () => void load(true));

  const detailModal = document.getElementById("act-title-detail");
  function closeDetail(): void {
    detailModal?.classList.add("hidden");
    detailModal?.classList.remove("flex");
  }
  document.getElementById("act-title-detail-close")?.addEventListener("click", closeDetail);
  detailModal?.addEventListener("click", (e) => {
    if (e.target === detailModal) closeDetail();
  });

  rangeSelect.addEventListener("change", () => {
    selectedDay = null;
    clearDayBtn?.classList.add("hidden");
    customWrap?.classList.toggle("hidden", rangeSelect.value !== "custom");
    void load();
  });
  [fromInput, toInput, kindSelect, statusSelect, tzInput].forEach((el) => {
    el?.addEventListener("change", () => void load());
  });
  let searchTimer: number | undefined;
  searchInput?.addEventListener("input", () => {
    more.hidden = true;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(() => void load(), 250);
  });
  clearDayBtn?.addEventListener("click", () => {
    selectedDay = null;
    clearDayBtn.classList.add("hidden");
    void load();
  });
  calPrev?.addEventListener("click", () => {
    calMonth -= 1;
    if (calMonth < 0) {
      calMonth = 11;
      calYear -= 1;
    }
    if (lastStats) renderCalendar(lastStats);
  });
  calNext?.addEventListener("click", () => {
    calMonth += 1;
    if (calMonth > 11) {
      calMonth = 0;
      calYear += 1;
    }
    if (lastStats) renderCalendar(lastStats);
  });
  trendModeBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const m = btn.dataset.trendMode as "daily" | "weekly" | "monthly" | undefined;
      if (!m) return;
      trendMode = m;
      trendModeBtns.forEach((b) => {
        const active = b.dataset.trendMode === m;
        b.className = active
          ? "rounded-md bg-[#ff8f70] px-2.5 py-1 text-xs font-semibold text-[#1f0802]"
          : "rounded-md px-2.5 py-1 text-xs font-medium text-[#9e9996] hover:text-white";
      });
      if (lastStats) renderTrends(lastStats);
    });
  });

  document.querySelectorAll<HTMLElement>("[data-kpi-status]").forEach((card) => {
    card.addEventListener("click", () => {
      const nextStatus = card.dataset.kpiStatus || "all";
      statusSelect.value = nextStatus;
      if (card.dataset.kpiKind) kindSelect.value = card.dataset.kpiKind;
      void load();
    });
  });

  void load();
}
