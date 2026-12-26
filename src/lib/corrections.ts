import type { CorrectionsFile, Detection } from "./model";
import { describe } from "./species";

/** What a bird BirdNET named `sci` really was on this day: that day's correction, else the one for every day. */
export const realBird = (file: CorrectionsFile, sci: string, date: string): string => file[sci]?.days[date] ?? file[sci]?.always ?? sci;

/** A day's calls under their corrected names. `was` keeps BirdNET's own name on those that changed. */
export function corrected(day: { date: string; detections: Detection[] }, file: CorrectionsFile): Detection[] {
  return day.detections.map((d) => {
    const sci = realBird(file, d.sci, day.date);
    return sci === d.sci ? d : { ...d, sci, com: describe(sci).com, was: d.sci };
  });
}

/** BirdNET's name -> the real bird, for the names that are wrong on this day. */
export function wrongNames(file: CorrectionsFile, date: string): Record<string, string> {
  return Object.fromEntries(
    Object.keys(file)
      .sort()
      .map((sci) => [sci, realBird(file, sci, date)])
      .filter(([sci, real]) => sci !== real),
  );
}

/**
 * The file after someone says that what the site calls `shown` was really `to`.
 * `heard`: the days so far, each with the names BirdNET itself gave. What the site calls
 * `shown` may already be a correction of another name, so the change is made to the name
 * BirdNET gave: correcting a correction never makes a chain. `dates` null means every day,
 * past and to come.
 */
export function correct(file: CorrectionsFile, shown: string, to: string, dates: string[] | null, heard: Map<string, Set<string>>): CorrectionsFile {
  const out = structuredClone(file);
  const setDay = (sci: string, date: string) => {
    const entry = (out[sci] ??= { days: {} });
    if ((entry.always ?? sci) === to) delete entry.days[date];
    else entry.days[date] = to;
  };
  if (dates) {
    for (const date of dates) for (const sci of heard.get(date) ?? []) if (realBird(file, sci, date) === shown) setDay(sci, date);
  } else {
    const others = Object.keys(file).filter((sci) => sci !== shown && file[sci].always === shown);
    const itself = !others.length || [...heard].some(([date, names]) => names.has(shown) && realBird(file, shown, date) === shown);
    for (const sci of itself && !file[shown]?.always ? [...others, shown] : others) {
      const entry = (out[sci] ??= { days: {} });
      if (sci === to) delete entry.always;
      else entry.always = to;
    }
    // days corrected one by one to this bird follow too
    for (const [sci, entry] of Object.entries(file)) {
      for (const [date, real] of Object.entries(entry.days)) if (real === shown) setDay(sci, date);
    }
  }
  for (const [sci, entry] of Object.entries(out)) if (!entry.always && !Object.keys(entry.days).length) delete out[sci];
  return out;
}

const named = (sci: string) => {
  const { com, slug, art } = describe(sci);
  return { sci, com, slug, art };
};

/** The corrections in force, one line for each pair of birds, for the pages that list them. */
export function listCorrections(file: CorrectionsFile) {
  return Object.entries(file)
    .flatMap(([sci, { always, days }]) => {
      const reals = new Set([...(always ? [always] : []), ...Object.values(days)]);
      reals.delete(sci); // "that day it really was this bird" only makes an exception
      return [...reals].map((real) => ({
        from: named(sci),
        to: named(real),
        always: always === real,
        dates: Object.keys(days).filter((d) => days[d] === real).sort(),
      }));
    })
    .sort((a, b) => a.from.com.localeCompare(b.from.com));
}
