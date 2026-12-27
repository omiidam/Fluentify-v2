/* The 90-day usage chart behind Account -> برنامه من -> پیشرفت من.
 *
 * Study keeps one number per local day (seconds of active app use). This
 * module turns the last 90 of those days into a small SVG trend chart with
 * days on the x-axis and minutes of use on the y-axis. Pure data + markup, so
 * it works offline and adds no dependency.
 */

export interface UsageDay {
  date: string;
  sec: number;
}

export interface ChartPoint {
  x: number;
  y: number;
  sec: number;
  date: string;
}

export interface ChartYTick {
  y: number;
  value: number;
  label: string;
}

export interface ChartXTick {
  x: number;
  label: string;
  anchor: 'start' | 'middle' | 'end';
}

export interface ProgressChart {
  width: number;
  height: number;
  points: ChartPoint[];
  line: string;
  area: string;
  yTicks: ChartYTick[];
  xTicks: ChartXTick[];
  maxMinutes: number;
  totalSec: number;
  todaySec: number;
  bestSec: number;
  activeDays: number;
}

const W = 360;
const H = 230;
const PAD = { left: 38, right: 12, top: 18, bottom: 30 };
const MINUTE = 60;
const ACTIVE_DAY = 60;

const esc = (value: string) => String(value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const faNum = (value: number, digits = 0) =>
  Number(value).toLocaleString('fa-IR', { maximumFractionDigits: digits });

/* Move a value up to the next easy axis step (1, 1.5, 2, 2.5, 3, 4, 5,
   6, 8, 10 times a power of ten), so the three grid lines stay readable. */
function niceStep(raw: number): number {
  if (!isFinite(raw) || raw <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const options = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  let pick = 10;
  for (let i = 0; i < options.length; i += 1) {
    const opt = options[i];
    if (opt !== undefined && f <= opt + 1e-9) { pick = opt; break; }
  }
  return pick * exp;
}

function localDayKey(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
    '-' + String(d.getDate()).padStart(2, '0');
}

function dateLabel(date: string): string {
  const d = new Date(date + 'T12:00:00');
  if (isNaN(d.getTime())) return date;
  try {
    return d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' });
  } catch (e) {
    return date;
  }
}

export function buildProgressChart(days: UsageDay[]): ProgressChart {
  let list = (Array.isArray(days) ? days : []).slice(-90).map((d) => ({
    date: String(d && d.date || ''),
    sec: Math.max(0, Number(d && d.sec) || 0),
  }));
  if (!list.length) {
    /* No Study history yet: still draw a complete 90-day empty axis. */
    const now = new Date();
    for (let i = 89; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      list.push({ date: localDayKey(d), sec: 0 });
    }
  }
  const n = list.length;
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const plotBottom = PAD.top + plotH;
  const maxMin = list.reduce((m, d) => Math.max(m, d.sec / MINUTE), 0);
  const step = niceStep(Math.max(maxMin / 3, 5));
  const maxMinutes = step * 3;
  const xAt = (i: number) =>
    PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = (sec: number) =>
    PAD.top + plotH - Math.min(1, Math.max(0, (sec / MINUTE) / maxMinutes)) * plotH;
  const points: ChartPoint[] = list.map((d, i) => ({
    x: xAt(i),
    y: yAt(d.sec),
    sec: d.sec,
    date: d.date,
  }));
  const line = points.map((p, i) =>
    (i === 0 ? 'M' : 'L') + p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join(' ');
  const area = line + ' L ' + xAt(n - 1).toFixed(2) + ' ' + plotBottom.toFixed(2) +
    ' L ' + xAt(0).toFixed(2) + ' ' + plotBottom.toFixed(2) + ' Z';
  const yTicks: ChartYTick[] = [0, 1, 2, 3].map((k) => {
    const value = step * k;
    return {
      value,
      y: yAt(value * MINUTE),
      label: faNum(value, value % 1 ? 1 : 0),
    };
  });
  const tickIndices: number[] = [];
  for (let i = 0; i < n; i += 15) tickIndices.push(i);
  if (tickIndices[tickIndices.length - 1] !== n - 1) tickIndices.push(n - 1);
  const xTicks: ChartXTick[] = tickIndices.map((i, j) => ({
    x: xAt(i),
    label: dateLabel((list[i] || { date: '' }).date),
    anchor: j === tickIndices.length - 1 ? 'end' : 'middle',
  }));
  const totalSec = list.reduce((sum, d) => sum + d.sec, 0);
  const todaySec = (list[n - 1] || { sec: 0 }).sec;
  const bestSec = list.reduce((m, d) => Math.max(m, d.sec), 0);
  const activeDays = list.filter((d) => d.sec >= ACTIVE_DAY).length;
  return {
    width: W,
    height: H,
    points,
    line,
    area,
    yTicks,
    xTicks,
    maxMinutes,
    totalSec,
    todaySec,
    bestSec,
    activeDays,
  };
}

export function renderProgressChart(chart: ProgressChart): string {
  const left = PAD.left;
  const right = chart.width - PAD.right;
  const bottom = PAD.top + (chart.height - PAD.top - PAD.bottom);
  const grid = chart.yTicks.map((t) =>
    `<line class="ac-pg-grid" x1="${left}" y1="${t.y.toFixed(2)}" ` +
      `x2="${right}" y2="${t.y.toFixed(2)}"/>` +
    `<text class="ac-pg-ylabel" x="${left - 6}" y="${(t.y + 3).toFixed(2)}" ` +
      `text-anchor="end">${esc(t.label)}</text>`).join('');
  const xTicks = chart.xTicks.map((t) =>
    `<line class="ac-pg-tick" x1="${t.x.toFixed(2)}" y1="${bottom}" ` +
      `x2="${t.x.toFixed(2)}" y2="${(bottom + 4).toFixed(2)}"/>` +
    `<text class="ac-pg-xlabel" x="${t.x.toFixed(2)}" ` +
      `y="${(bottom + 17).toFixed(2)}" text-anchor="${t.anchor}">` +
      `${esc(t.label)}</text>`).join('');
  const n = chart.points.length;
  const dots = chart.points.slice(0, Math.max(0, n - 1))
    .filter((p) => p.sec > 0)
    .map((p) =>
      `<circle class="ac-pg-dot" cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="1.7"/>`)
    .join('');
  const today = n ? chart.points[n - 1] : null;
  const todayDot = today
    ? `<circle class="ac-pg-dot today" cx="${today.x.toFixed(2)}" ` +
      `cy="${today.y.toFixed(2)}" r="3"/>`
    : '';
  return `<svg class="ac-pg-svg" viewBox="0 0 ${chart.width} ${chart.height}" ` +
    `role="img" aria-label="نمودار مصرف روزانه در ۹۰ روز گذشته" ` +
    `xmlns="http://www.w3.org/2000/svg">` +
    `<title>نمودار مصرف روزانه در ۹۰ روز گذشته</title>` +
    `<defs><linearGradient id="acProgGrad" x1="0" y1="0" x2="0" y2="1">` +
      `<stop class="ac-pg-stop-a" offset="0"/>` +
      `<stop class="ac-pg-stop-b" offset="1"/>` +
    `</linearGradient></defs>` +
    `<text class="ac-pg-axis-title" x="4" y="11">دقیقه</text>` +
    `<line class="ac-pg-axis" x1="${left}" y1="${PAD.top}" ` +
      `x2="${left}" y2="${bottom}"/>` +
    `<line class="ac-pg-axis" x1="${left}" y1="${bottom}" ` +
      `x2="${right}" y2="${bottom}"/>` +
    grid + xTicks +
    `<path class="ac-pg-area" d="${chart.area}" fill="url(#acProgGrad)"/>` +
    `<path class="ac-pg-line" d="${chart.line}"/>` +
    dots + todayDot +
    `</svg>`;
}
