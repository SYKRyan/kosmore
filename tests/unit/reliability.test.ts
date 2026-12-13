import { expect, it, vi } from "vitest";
import { GameClient } from "../../src/kosmora/client";
import { parseHistory } from "../../src/kosmora/contracts";
import { prices, me, opening, OPENING, COPY_A, COPY_B } from "../fixtures/data";
import { resolveMarket, mergeSample } from "../../src/shared/market-resolver";
import { policyLastSale } from "../../src/shared/last-sale";
import { transferReceipt } from "../../src/shared/transfer-receipt";
import { NearbyCandidates } from "../../src/shared/service-batching";
import { endpoint } from "../../src/shared/diagnostics";
import {
  RequestScheduler,
  setRequestPriority,
  type RequestPriority,
} from "../../src/shared/request-scheduler";

it("runs an action before queued tooltip and display work and drops obsolete reads", async () => {
  const scheduler = new RequestScheduler(1);
  const order: string[] = [];
  let release!: () => void;
  const busy = scheduler.run(
    "active",
    new AbortController().signal,
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  await Promise.resolve();
  const queue = (name: string, priority: RequestPriority, controller = new AbortController()) =>
    scheduler.run(name, setRequestPriority(controller.signal, priority), async () =>
      order.push(name),
    );
  const obsolete = new AbortController();
  const cancelled = expect(queue("old route", "foreground", obsolete)).rejects.toMatchObject({
    name: "AbortError",
  });
  const pending = [
    queue("prefetch", "background"),
    queue("display", "foreground"),
    queue("tooltip", "interactive"),
    queue("verify", "action"),
  ];
  obsolete.abort();
  release();
  await Promise.all([busy, cancelled, ...pending]);
  expect(order).toEqual(["verify", "tooltip", "display", "prefetch"]);
});

it("combines a newer aggregate with compatible detail without crossing finishes or #1 groups", () => {
  const at = Date.now();
  const older = parseHistory(prices(3), "plain");
  older.sales[0].numberOne = true;
  const recent = { ...older, count: 5, complete: false, sales: [], median: "900", high: null };
  const result = resolveMarket("plain", recent, at, { history: older, at: at - 1000 })!;
  expect(result).toMatchObject({ count: 5, median: "900", high: older.high, sales: older.sales });
  const between = resolveMarket("plain", result, at, {
    history: { ...older, high: "1234" },
    at: at - 500,
  })!;
  expect(between).toMatchObject({ high: "1234", median: "900", count: 5 });
  expect(policyLastSale("plain", true, result)?.price).toBe(older.sales[0].price);
  expect(policyLastSale("plain", false, result)?.price).toBe(older.sales[1].price);
  expect(resolveMarket("veil", recent, at, { history: older, at })).toBeUndefined();
  const empty = parseHistory(prices(0), "plain");
  expect(
    mergeSample({ history: older, at: at - 10 }, { history: empty, at }).history,
  ).toMatchObject({ count: 0, sales: [], median: null });
});
it("keeps actions independent even during pending display verification", async () => {
  const fetcher = vi.fn(async () => Response.json(me));
  const client = new GameClient(fetcher);
  await Promise.all([
    client.account(undefined, false),
    client.account(undefined, false),
    client.account(),
    client.account(),
  ]);
  expect(fetcher).toHaveBeenCalledTimes(3);
  await client.account(undefined, false);
  expect(fetcher).toHaveBeenCalledTimes(3);
});
it("uses the confirmed opening to remove only its ready ID, preserving explicit inventory refresh", async () => {
  const fetcher = vi.fn(async () => Response.json({ packs: [] }));
  const client = new GameClient(fetcher);
  client.observeInventory(
    { packs: [OPENING, COPY_A].map((openingId) => ({ openingId, status: "ready" })) },
    location.href,
  );
  await client.receivePackData({ kind: "opening", data: opening });
  await client.receivePackData({ kind: "opening", data: opening });
  expect(await client.readyPackIds()).toEqual([COPY_A]);
  expect(fetcher).not.toHaveBeenCalled();
  expect(await client.readyPackIds(undefined, true)).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
it("only accepts unambiguous completed transfer receipts and discards unrelated fields", () => {
  const copy = { subjectId: "42", instanceId: COPY_A, veil: true, fullArt: false };
  const receipt = {
    id: OPENING,
    handle: "Player",
    state: "completed",
    sent: [copy],
    received: [{ ...copy, instanceId: COPY_B }],
    message: "private",
  };
  expect(transferReceipt(receipt)).toEqual({
    id: OPENING,
    handle: "player",
    state: "completed",
    sent: [{ subjectId: "42", copyId: COPY_A, veil: true, fullArt: false }],
    received: [{ subjectId: "42", copyId: COPY_B, veil: true, fullArt: false }],
  });
  expect(transferReceipt({ ...receipt, received: [copy] })).toBeUndefined();
  expect(transferReceipt({ ...receipt, state: "offered" })).toBeUndefined();
  expect(transferReceipt({ ...receipt, sent: [{}] })).toBeUndefined();
  expect(transferReceipt({ ...receipt, received: [] })).toBeDefined();
});
it("uses scroll neighbors first and keeps diagnostics free of any variable paths", () => {
  const queue = new NearbyCandidates();
  queue.update("tab", ["41", "42", "43", "44", "45", "46"]);
  expect(queue.forDemand(["44"])).toEqual(["45", "46", "43", "42", "41"]);
  expect(endpoint("/albums/" + COPY_A + "/items?name=player")).toBe("/albums");
  expect(endpoint("/unknown?private")).toBe("other");
});
