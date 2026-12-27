// @vitest-environment node
import { archiveData, average, share } from "../../src/shared/archive-market";
import { describe, expect, it } from "vitest";
import {
  dateOffset,
  parseReports,
  readReportStream,
  validReport,
  type ReportCard,
  type Report,
} from "../../src/shared/market-reports";
import { daily, groups, historyFor, sellerRankings, total } from "../../src/shared/seller-market";

const end = "2026-03-01",
  prior = dateOffset(end, -1);
const group = (id: string) => ({ id, name: id });
function sale(sales: number, median = 10) {
  return { sales, median, low: median, high: median, volume: median * sales, estimated: sales > 3 };
}
function card(id: string, sales: number, median = 10, family = "Orion"): ReportCard {
  return {
    ...group(id),
    rarity: "Rare",
    families: [group(family)],
    quests: [],
    finishes: { plain: sale(sales, median) },
  };
}
function report(
  day: string,
  cards: ReportCard[],
  withoutSales: string[] = [],
  uncovered: string[] = [],
): Report {
  const market = { sales: 0, volume: 0, estimated: false };
  const observed = cards.length + withoutSales.length;
  return {
    type: "report",
    day,
    published: day + "T12:00:00.1234560+00:00",
    market,
    questMarket: market,
    plainSalesOnly: true,
    seller: {
      schema: 1,
      observed,
      total: observed + uncovered.length,
      withoutSales,
      uncovered,
      cards,
    },
  };
}
function rank(a: Report | undefined, b: Report) {
  return sellerRankings([daily(prior, a, "all"), daily(end, b, "all")], parseReports());
}
describe("Market Reports", () => {
  it("keeps two independent winners for copies and unique cards", () => {
    const r = report(end, [
      ...Array.from({ length: 3 }, (_, i) => card("o" + i, 20)),
      ...Array.from({ length: 14 }, (_, i) => card("l" + i, i === 0 ? 14 : 2, 8, "Lyra")),
    ]);
    const result = rank(undefined, r);
    expect(result.copies[0]).toMatchObject({ id: "Orion", copies: 60, distinct: 3 });
    expect(result.distinct[0]).toMatchObject({ id: "Lyra", copies: 40, distinct: 14 });
    expect(result.rising).toEqual([]);
    expect(result.demand).toEqual([]);
  });
  it("counts multiple finishes, duplicate families and overlapping quests once in market totals", () => {
    const c = card("one", 3);
    c.finishes.shiny = sale(10);
    c.finishes.fullart = sale(5);
    c.families.push(group("Orion"), group("Lyra"));
    c.quests = [group("a"), group("b")];
    const r = report(end, [c]);
    const all = daily(end, r, "all");
    expect(total(all.rows.values())).toMatchObject({
      sales: 18,
      quests: 18,
      distinct: 1,
      estimated: true,
    });
    expect(total(daily(end, r, "plain").rows.values()).sales).toBe(3);
    expect([...groups(all, "families").values()].map((g) => [g.sales, g.distinct, g.top])).toEqual([
      [18, 1, 18],
      [18, 1, 18],
    ]);
  });
  it("compares medians within each finish and requires five sales on both days", () => {
    const a = card("one", 5),
      b = card("one", 5, 15);
    a.finishes.shiny = sale(4, 3);
    b.finishes.shiny = sale(6, 90);
    b.finishes.fullart = sale(20, 300);
    const result = rank(report(prior, [a, card("two", 6)]), report(end, [b, card("two", 4, 999)]));
    expect(result.price.map((x) => [x.row.key, x.increase])).toEqual([["one:plain", 50]]);
    expect(result.sales).toHaveLength(4);
  });
  it("distinguishes a confirmed zero, an absent card, incomplete coverage, and a missing date", () => {
    const today = report(end, [card("a", 5)]);
    const zero = report(prior, [], ["a"]);
    expect(rank(zero, today).rising[0].change).toBe(5);
    expect(rank(report(prior, [card("a", 5)]), report(end, [], ["a"])).falling[0].change).toBe(-5);
    for (const yesterday of [undefined, report(prior, [], ["b"]), report(prior, [], [], ["a"])]) {
      const x = rank(yesterday, today);
      expect(x.rising).toEqual([]);
      expect(x.demand).toEqual([]);
      expect(x.consistent).toEqual([]);
    }
    const first = dateOffset(end, -2);
    const history = historyFor(
      new Map([
        [first, report(first, [card("a", 6)])],
        [end, today],
      ]),
      end,
      "plain",
      30,
    );
    expect(history.map((d) => d.day)).toEqual([first, prior, end]);
    expect(sellerRankings(history, parseReports()).consistent[0]).toMatchObject({
      days: 2,
      covered: 2,
      periodSales: 11,
    });
  });
  it("applies defaults and ignores invalid settings without sharing panel state", () => {
    const a = parseReports({ days: 4, minSales: -1 });
    expect(a).toMatchObject({
      days: 30,
      finish: "plain",
      automatic: true,
      fill: true,
      firstUse: true,
      minSales: 5,
    });
    a.panels.copies.visible = false;
    expect(a.panels.distinct.visible).toBe(true);
    expect(parseReports().panels.copies.visible).toBe(true);
    for (const days of [3, 7, 15, 30]) expect(parseReports({ days }).days).toBe(days);
  });
  it("validates complete dates across arbitrary byte boundaries and resumes after interruption", async () => {
    const start = {
      type: "start",
      schema: 1,
      yesterday: end,
      dates: [end, prior],
      pending: false,
      missing: [],
      count: 2,
    };
    const first = report(end, [card("Étoile ✨", 5)]),
      second = report(prior, [card("two", 4)]);
    const finish = { type: "end", count: 2 };
    const saved: Report[] = [];
    async function run(...rows: unknown[]) {
      const bytes = new TextEncoder().encode(rows.map((v) => JSON.stringify(v) + "\n").join(""));
      let read = 0;
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          for (const b of bytes) c.enqueue(Uint8Array.of(b));
          c.close();
        },
      });
      await readReportStream(
        body,
        3,
        () => {},
        async (r) => {
          saved.push(r);
        },
        (n) => (read += n),
      );
      expect(read).toBe(bytes.length);
    }
    await expect(run(start, first)).rejects.toThrow();
    expect(saved).toEqual([first]);
    await run({ ...start, dates: [prior], count: 1 }, second, { ...finish, count: 1 });
    expect(saved).toEqual([first, second]);
    await expect(run(start, second, first, finish)).rejects.toThrow();
    expect(saved).toHaveLength(2);
    expect(validReport({ ...first, day: "2026-02-29" })).toBe(false);
    expect(validReport(report(end, [card("a", -1)]))).toBe(false);
    expect(validReport(report(end, [card("a", 1), card("a", 2)]))).toBe(false);
  });
});
describe("archived market summaries", () => {
  const legacy = (day: string, count: number): Report => ({
    ...report(day, []),
    seller: null,
    legacyQuests: [{ id: "q", name: "Quest", metrics: sale(count) }],
  });
  it("uses a confirmed zero and excludes gaps or different finish scopes", () => {
    const current = daily(end, legacy(end, 5), "plain");
    const zero = daily(prior, legacy(prior, 0), "plain");
    expect(archiveData([zero, current]).ranked[0].change).toBe(5);
    for (const r of [
      undefined,
      { ...legacy(prior, 4), plainSalesOnly: false },
      { ...legacy(prior, 4), legacyQuests: [] },
    ]) {
      expect(archiveData([daily(prior, r, "plain"), current]).ranked[0].change).toBeUndefined();
    }
    expect(average(sale(0))).toBeUndefined();
    expect(share(0, 0)).toBeUndefined();
    expect(average({ sales: 1877, volume: 1879535.07, estimated: true })).toBeCloseTo(1001.35);
  });
  it("counts the market once when a sold card belongs to several quests", () => {
    const r = legacy(end, 7);
    r.market = sale(10);
    r.questMarket = sale(7);
    r.legacyQuests!.push({ id: "b", name: "Second", metrics: sale(7) });
    const { report: day, ranked } = archiveData([daily(end, r, "plain")]);
    expect(ranked).toHaveLength(2);
    expect(share(day.questMarket.sales, day.market.sales)).toBe(70);
  });
  it("uses the selected finish for full reports and only compares plain sales to plain archives", () => {
    const a = card("a", 8);
    a.quests = [group("q"), group("r")];
    a.finishes.shiny = sale(3, 20);
    const r = report(end, [a, card("b", 2)]);
    const before = legacy(prior, 6);
    const view = (finish: "plain" | "shiny" | "all") =>
      archiveData([daily(prior, before, finish), daily(end, r, finish)]);
    const plain = view("plain");
    expect(plain.today.market.sales).toBe(10);
    expect(plain.today.questSales).toBe(8);
    expect(plain.ranked[0].change).toBe(2);
    const shiny = view("shiny");
    expect(shiny.prior).toBeUndefined();
    expect(shiny.today.market.volume).toBe(60);
    expect(shiny.ranked[0].metrics.sales).toBe(3);
    const all = view("all");
    expect(all.today.questSales).toBe(11);
    expect(all.today.market.sales).toBe(13);
    expect(all.ranked).toHaveLength(2);
    expect(all.ranked[0].change).toBeUndefined();
  });
});
