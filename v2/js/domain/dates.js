// Dates ISO (AAAA-MM-JJ) en heure locale, sans fuseau : midi UTC évite les
// décalages d'un jour au passage à l'heure d'été.
const toDate = (iso) => new Date(`${iso}T12:00:00Z`);
const toISO = (d) => d.toISOString().slice(0, 10);

export function addDays(iso, n) {
  const d = toDate(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}

/** 0 = lundi … 6 = dimanche. */
export function weekdayIndex(iso) {
  return (toDate(iso).getUTCDay() + 6) % 7;
}

export function mondayOf(iso) {
  return addDays(iso, -weekdayIndex(iso));
}

export function daysBetween(a, b) {
  return Math.round((toDate(b) - toDate(a)) / 86400000);
}

export function weekDates(monday) {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

const DAY_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const DAY_LONG = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

export const dayShort = (iso) => DAY_SHORT[weekdayIndex(iso)];
export const dayLong = (iso) => DAY_LONG[weekdayIndex(iso)];
/** « 10/01 » */
export const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** « dimanche 10 janv. » */
export const longDate = (iso) => `${dayLong(iso)} ${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;

/** Date du jour en heure locale de l'appareil. */
export function todayISO(now = new Date()) {
  const y = now.getFullYear(), m = String(now.getMonth() + 1).padStart(2, "0"), d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Horodatage local avec décalage (« 2026-12-21T09:30:00+01:00 »), format des fichiers existants. */
export function localStamp(now = new Date()) {
  const pad = (n) => String(Math.abs(n)).padStart(2, "0");
  const off = -now.getTimezoneOffset();
  return `${todayISO(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}${off >= 0 ? "+" : "-"}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
}
