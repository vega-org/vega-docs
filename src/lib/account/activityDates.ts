const DAY = 86_400_000;

export function activityBounds(
  timeZone: string,
  preset: string,
  selectedDay: string | null,
  from: string,
  to: string,
  now = Date.now(),
): { fromMs?: number; toMs?: number } {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const today = formatter.format(now);
  const shift = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

  // The first instant of a calendar day can have a different offset from noon.
  function startOfDay(day: string): number {
    let low = Date.parse(day) - DAY;
    let high = low + 2 * DAY;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (formatter.format(mid) < day) low = mid + 1;
      else high = mid;
    }
    return low;
  }
  if (selectedDay || preset === "custom") {
    const first = selectedDay || from;
    const last = selectedDay || to;
    if (first && last && first > last) throw new Error("Start date must be on or before end date.");
    return {
      fromMs: first ? startOfDay(first) : undefined,
      toMs: last ? startOfDay(shift(last, 1)) - 1 : undefined,
    };
  }
  if (preset === "all") return {};
  const first =
    preset === "year"
      ? today.slice(0, 4) + "-01-01"
      : shift(today, preset === "30d" ? -29 : preset === "7d" ? -6 : 0);
  return { fromMs: startOfDay(first), toMs: now };
}
