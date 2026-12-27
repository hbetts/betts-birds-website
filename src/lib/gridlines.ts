/** Numbers that are easy to read off a chart, before scaling by a power of ten. */
const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10];
const STEPS = [1, 2, 2.5, 5, 10];

/** The easy-to-read whole number nearest to v. */
function roundish(v: number): number {
  const p = 10 ** Math.floor(Math.log10(Math.max(1, v)));
  const near = ROUND.reduce((a, b) => (Math.abs(b * p - v) < Math.abs(a * p - v) ? b : a));
  return Math.round(near * p);
}

/** Heights of the separate peaks in a curve: each stands out by at least half its own height. */
function peaks(v: number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < v.length - 1; i++) {
    if (!(v[i] > v[i - 1] && v[i] >= v[i + 1])) continue;
    let left = v[i], right = v[i];
    for (let j = i - 1; j >= 0 && v[j] <= v[i]; j--) left = Math.min(left, v[j]);
    for (let j = i + 1; j < v.length && v[j] <= v[i]; j++) right = Math.min(right, v[j]);
    if (v[i] - Math.max(left, right) >= v[i] / 2) out.push(v[i]);
  }
  return out;
}

const GAP = 15; // px between two lines, so their labels never touch
const FLOOR = 7; // px between the lowest line and the baseline

/**
 * The few lines worth drawing for these curves. Up to three evenly spaced ones reach the
 * day's highest peak (1,500 -> 500, 1,000, 1,500). A smaller peak that none of them is near
 * gets a line at its own height and, if there's room, one below it (300 -> 100, 300).
 * `pxPerUnit` is how tall one call per hour is drawn.
 */
export function gridlines(curves: number[][], pxPerUnit: number): number[] {
  const top = Math.max(1, ...curves.flat());
  const reach = top * 1.06; // a line may sit just above the peak it describes
  let step = 1;
  for (let p = 1; Math.floor(reach / step) > 3; p *= 10) {
    step = STEPS.map((s) => s * p).find((s) => Number.isInteger(s) && Math.floor(reach / s) <= 3) ?? step;
  }
  const lines: number[] = [];
  for (let v = step; v <= reach; v += step) lines.push(v);

  const fits = (v: number) => v <= reach && v * pxPerUnit >= FLOOR && lines.every((l) => Math.abs(l - v) * pxPerUnit >= GAP);
  let extra = 0;
  for (const h of curves.flatMap(peaks).sort((a, b) => b - a)) {
    const at = roundish(h);
    if (extra === 2 || !fits(at)) continue;
    lines.push(at);
    extra++;
    const below = roundish(at / 3);
    if (at < step && fits(below)) lines.push(below);
  }
  return lines.sort((a, b) => a - b);
}
