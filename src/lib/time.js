// Converts UTC timestamps into calendar fields for one configured IANA time zone.
// Intl.DateTimeFormat is slow, so the zone offset is cached per UTC hour.

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export function assertTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
  } catch {
    throw new Error(`Unknown time zone "${timeZone}". Use an IANA name like "Europe/London" or "America/New_York".`);
  }
}

export function makeLocalizer(timeZone) {
  assertTimeZone(timeZone);
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const offsets = new Map();

  function offsetAt(ms) {
    const key = Math.floor(ms / HOUR_MS);
    let off = offsets.get(key);
    if (off === undefined) {
      const at = key * HOUR_MS;
      const p = {};
      for (const { type, value } of dtf.formatToParts(new Date(at))) p[type] = value;
      off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) - at;
      offsets.set(key, off);
    }
    return off;
  }

  /** @param {number} ms UTC epoch milliseconds */
  return function localize(ms) {
    const shifted = ms + offsetAt(ms);
    const d = new Date(shifted);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth();
    const day = d.getUTCDate();
    return {
      year,
      month, // 0-11
      day,
      hour: d.getUTCHours(),
      weekday: (d.getUTCDay() + 6) % 7, // 0 = Monday
      dayIndex: Math.floor(shifted / DAY_MS), // consecutive local days, for streaks
      dateKey: `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    };
  };
}

/** Longest run of consecutive integers in a set of day indexes. */
export function longestStreak(dayIndexes) {
  const days = [...dayIndexes].sort((a, b) => a - b);
  let best = 0;
  let bestStart = null;
  let run = 0;
  let runStart = null;
  let prev = null;
  for (const d of days) {
    if (prev !== null && d === prev + 1) {
      run++;
    } else {
      run = 1;
      runStart = d;
    }
    if (run > best) {
      best = run;
      bestStart = runStart;
    }
    prev = d;
  }
  return { length: best, startDayIndex: bestStart };
}

export function dayIndexToDateKey(dayIndex) {
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
}
