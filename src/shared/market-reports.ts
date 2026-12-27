export const finishes = ["plain", "shiny", "fullart"] as const;
export type FinishKey = (typeof finishes)[number];
export const finishNames = {
  plain: "Plain",
  shiny: "Shiny",
  fullart: "Full Art",
  all: "All finishes",
};
export type ViewFinish = keyof typeof finishNames;
export const panelNames = {
  sales: "Most sold",
  demand: "Rising demand",
  price: "Rising prices",
  consistent: "Consistent sellers",
  copies: "Most copies sold",
  distinct: "Most distinct cards sold",
  rising: "Rising families",
  falling: "Falling families",
};
export type Panel = keyof typeof panelNames;
export const panelKeys = Object.keys(panelNames) as Panel[];
export const reportDefaults = {
  days: 30,
  firstUse: true,
  automatic: true,
  fill: true,
  fallback: true,
  latest: false,
  finish: "plain" as ViewFinish,
  rememberFilters: false,
  rememberSort: false,
  comparisons: true,
  summary: true,
  trends: true,
  quests: true,
  rarity: true,
  explorer: true,
  detailedProgress: true,
  storage: true,
  minSales: 5,
  risingDistinct: false,
  fallingDistinct: false,
  panels: Object.fromEntries(panelKeys.map((k) => [k, { visible: true, limit: 5 }])) as Record<
    Panel,
    { visible: boolean; limit: number }
  >,
};
export type ReportOptions = typeof reportDefaults;
export function parseReports(raw?: Partial<ReportOptions>) {
  const d = structuredClone(reportDefaults);
  if (!raw) return d;
  for (const k of Object.keys(d) as (keyof ReportOptions)[])
    if (typeof d[k] === "boolean" && typeof raw[k] === "boolean") Object.assign(d, { [k]: raw[k] });
  if ([3, 7, 15, 30].includes(raw.days!)) d.days = raw.days!;
  if (raw.finish && Object.hasOwn(finishNames, raw.finish)) d.finish = raw.finish;
  if ([1, 2, 3, 5, 10, 20].includes(raw.minSales!)) d.minSales = raw.minSales!;
  for (const k of panelKeys) {
    const p = raw.panels?.[k];
    if (typeof p?.visible === "boolean") d.panels[k].visible = p.visible;
    if (p && [3, 5, 10, 20].includes(p.limit)) d.panels[k].limit = p.limit;
  }
  return d;
}
export interface Sales {
  sales: number;
  low: number;
  high: number;
  median: number | null;
  volume: number;
  estimated: boolean;
}
export interface Group {
  id: string;
  name: string;
}
export interface ReportCard extends Group {
  rarity: string;
  quests: Group[];
  families: Group[];
  finishes: Partial<Record<FinishKey, Sales>>;
}
export type Totals = Pick<Sales, "sales" | "volume" | "estimated"> & {
  low?: number | null;
  high?: number | null;
};
export interface Report {
  type: "report";
  day: string;
  published: string;
  plainSalesOnly: boolean;
  market: Totals;
  questMarket: Totals;
  seller: {
    schema: 1;
    total: number;
    observed: number;
    uncovered: string[];
    withoutSales: string[];
    cards: ReportCard[];
  } | null;
  legacyQuests?: { id: string; name: string; metrics: Totals }[] | null;
}
export interface Progress {
  active: boolean;
  message: string;
  count: number;
  saved: number;
  bytes: number;
  pending: boolean;
  retry?: number;
  failed?: boolean;
}
export interface ReportState {
  scope: string;
  versions: Record<string, string>;
  progress: Progress;
  size: number;
  yesterday: string;
  missing: string[];
}
export const dateOffset = (date: string, offset: number) =>
  new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
export const yesterdayUtc = () => new Date(Date.now() - 86400000).toISOString().slice(0, 10);
export const dayValid = (day: unknown): day is string =>
  typeof day === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  dateOffset(day, 0) === day;
function validTotals(v: Totals) {
  return (
    v &&
    Number.isSafeInteger(v.sales) &&
    v.sales >= 0 &&
    Number.isFinite(v.volume) &&
    v.volume >= 0 &&
    typeof v.estimated === "boolean"
  );
}
function validGroup(g: Group) {
  return g && typeof g.id === "string" && g.id.length > 0 && typeof g.name === "string";
}
function validSale(s: Sales) {
  return (
    validTotals(s) &&
    s.sales > 0 &&
    Number.isFinite(s.low) &&
    Number.isFinite(s.high) &&
    s.low >= 0 &&
    s.high >= s.low &&
    (s.median === null || (Number.isFinite(s.median) && s.median >= s.low && s.median <= s.high))
  );
}
export function validReport(r: Report): boolean {
  if (
    !r ||
    r.type !== "report" ||
    !dayValid(r.day) ||
    typeof r.published !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}\+00:00$/.test(r.published) ||
    !Number.isFinite(Date.parse(r.published)) ||
    typeof r.plainSalesOnly !== "boolean" ||
    !validTotals(r.market) ||
    !validTotals(r.questMarket)
  )
    return false;
  const s = r.seller;
  if (s === null)
    return (
      Array.isArray(r.legacyQuests) &&
      r.legacyQuests.every((q) => validGroup(q) && validTotals(q.metrics))
    );
  if (
    !s ||
    s.schema !== 1 ||
    !Number.isSafeInteger(s.total) ||
    !Number.isSafeInteger(s.observed) ||
    s.observed < 0 ||
    !Array.isArray(s.uncovered) ||
    !s.uncovered.every((id) => typeof id === "string" && id.length > 0) ||
    !Array.isArray(s.withoutSales) ||
    !s.withoutSales.every((id) => typeof id === "string" && id.length > 0) ||
    new Set([...s.uncovered, ...s.withoutSales]).size !==
      s.uncovered.length + s.withoutSales.length ||
    s.total !== s.observed + s.uncovered.length ||
    !Array.isArray(s.cards) ||
    s.cards.length > s.total
  )
    return false;
  const ids = new Set(s.withoutSales);
  const valid = s.cards.every((c) => {
    if (
      !validGroup(c) ||
      ids.has(c.id) ||
      typeof c.rarity !== "string" ||
      ![c.quests, c.families].every((a) => Array.isArray(a) && a.every(validGroup)) ||
      !c.finishes ||
      !Object.keys(c.finishes).length
    )
      return false;
    ids.add(c.id);
    return Object.entries(c.finishes).every(
      ([key, v]) => finishes.some((k) => k === key) && validSale(v),
    );
  });
  return valid && new Set([...ids, ...s.uncovered]).size === s.total;
}

export interface StreamStart {
  type: "start";
  schema: 1;
  dates: string[];
  yesterday: string;
  pending: boolean;
  count: number;
  missing: string[];
}
export async function readReportStream(
  body: ReadableStream<Uint8Array>,
  days: number,
  start: (info: StreamStart) => void,
  save: (r: Report) => Promise<void>,
  received: (bytes: number) => void,
) {
  const reader = body.getReader(),
    decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "",
    info: StreamStart | undefined,
    last = "",
    saved = 0,
    done = false;
  const invalid = () => new Error("Incomplete or invalid report download. Retry to resume.");
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      received(chunk.value.length);
      buffer += decoder.decode(chunk.value, { stream: true });
      let i;
      while ((i = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        const row = JSON.parse(line);
        if (done) throw invalid();
        if (!info) {
          const header = row as StreamStart;
          if (
            !header ||
            header.type !== "start" ||
            header.schema !== 1 ||
            !dayValid(header.yesterday) ||
            typeof header.pending !== "boolean" ||
            !Number.isInteger(header.count) ||
            header.count < 1 ||
            header.count > days ||
            !Array.isArray(header.missing) ||
            !header.missing.every(
              (d) =>
                dayValid(d) && d <= header.yesterday && d > dateOffset(header.yesterday, -days),
            ) ||
            new Set(header.missing).size !== header.missing.length ||
            !Array.isArray(header.dates) ||
            header.dates.length !== header.count ||
            !header.dates.every(
              (d, i) =>
                dayValid(d) &&
                d <= header.yesterday &&
                d > dateOffset(header.yesterday, -days) &&
                !header.missing.includes(d) &&
                (!i || d < header.dates[i - 1]),
            ) ||
            header.missing.includes(header.yesterday) !== header.pending
          )
            throw invalid();
          info = header;
          start(info);
        } else if (row?.type === "end") {
          if (saved !== info.count || row.count !== saved) throw invalid();
          done = true;
        } else {
          if (
            !validReport(row) ||
            row.day !== info.dates[saved] ||
            row.day > info.yesterday ||
            row.day <= dateOffset(info.yesterday, -days) ||
            info.missing.includes(row.day) ||
            (last && row.day >= last) ||
            saved >= info.count
          )
            throw invalid();
          last = row.day;
          await save(row);
          saved++;
        }
      }
    }
    if (!done || buffer || decoder.decode()) throw invalid();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
