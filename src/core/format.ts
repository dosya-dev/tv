import { intlLocale, numberFormat, t } from "../i18n/t";

/** "4:02", "12:40", "1:04:10". */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h > 0 ? String(m).padStart(2, "0") : String(m);
  return `${h > 0 ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** "28 min left", "1 h 4 min left", "Less than a minute left". */
export function timeLeft(positionS: number, durationS: number): string {
  const left = Math.max(0, Math.round(durationS - positionS));
  if (left < 60) return t("time.left.underMinute");
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  if (h === 0) return t("time.left.minutes", { m });
  return m === 0 ? t("time.left.hours", { h }) : t("time.left.hoursMinutes", { h, m });
}

/** "41 min", "1 h 4 min". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  if (h === 0) return t("time.duration.minutes", { m: Math.max(1, m) });
  return m === 0 ? t("time.duration.hours", { h }) : t("time.duration.hoursMinutes", { h, m });
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "";
  const units = ["b", "kb", "mb", "gb", "tb"] as const;
  let v = n;
  let i = 0;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  const digits = i === 0 || v >= 10 ? 0 : 1;
  const shown = numberFormat(intlLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);
  return t(`size.${units[i] ?? "tb"}`, { n: shown });
}

/** "Saturday 14 June 2025, 18:42" in the TV's language. Unix seconds in. */
export function formatDateTime(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  try {
    return new Intl.DateTimeFormat(intlLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d);
  } catch {
    // No Intl data: the English shape below.
  }
  const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${days[d.getDay()]} ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

export function formatDate(unixSeconds: number): string {
  try {
    return new Intl.DateTimeFormat(intlLocale(), { day: "numeric", month: "long", year: "numeric" }).format(new Date(unixSeconds * 1000));
  } catch {
    return formatDateTime(unixSeconds).replace(/, \d\d:\d\d$/, "");
  }
}

/** "Alex Morgan" -> "AM". */
export function initials(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1]?.[0] ?? "" : "")).toUpperCase();
}

/** "9:41" until the code expires. */
export function countdown(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
