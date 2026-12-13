import { expect, it, vi } from "vitest";
import { SalesOverlays } from "../../src/content/sales-overlays";
import { GameClient } from "../../src/kosmora/client";
import { defaults } from "../../src/shared/settings";
import { parseServicesCard, type CardView } from "../../src/shared/services";
import { RELAY_SALE_BATCH } from "../../src/shared/sale-family-selection";
import { serviceDetails } from "../fixtures/services";
import { batchSellRow, sellManyFixture } from "../fixtures/sell-many";

it("preloads the selection before intersection and applies each finish when its lookup settles", async () => {
  // No intersection records are delivered. A URL-only subject and a later draft
  // subject must be ready even before either has a row.
  class Observer {
    observe() {}
    unobserve() {}
  }
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("ResizeObserver", Observer);
  const url = "/market/sell/batch?s=42,42.v,42.f,43,44,45,46.f,47,48,49";
  history.replaceState(null, "", url);
  document.body.innerHTML = sellManyFixture(true);
  const rows = document.querySelector(".bsell-list")!;
  rows.innerHTML = [
    batchSellRow("42", "Plain"),
    batchSellRow("42", "Veil", "kc-veil"),
    batchSellRow("42", "Full", "kc-fa"),
    batchSellRow("43", "Edited"),
    batchSellRow("44", "Removed"),
    batchSellRow("45", "Locked"),
    batchSellRow("46", "Offscreen", "kc-fa"),
    batchSellRow("47", "Empty"),
    batchSellRow("48", "Failed"),
  ].join("");
  const input = (name: string) =>
    document.querySelector<HTMLInputElement>(`input[aria-label="Starting price for ${name}"]`)!;
  input("Locked").readOnly = true;
  const row = (name: string) => input(name).closest(".bsell-row")!;
  row("Offscreen").setAttribute("style", "margin-top:200vh");
  const view = (id: string, stale = false): CardView => {
    const card = parseServicesCard(serviceDetails(id), id);
    card.markets.veil.median = "8500000";
    card.markets.fullart.median = "21500000";
    return { card, stale, until: Date.now() + (stale ? -1000 : 300000) };
  };
  const initial: Record<string, CardView> = {
    "42": view("42", true),
    "46": view("46"),
    "47": view("47", true),
  };
  const freshEmpty = view("47");
  freshEmpty.card!.markets.plain.median = null;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sendMessage = vi.fn(
    async ({ op, ids, requestId }: { op: string; ids: string[]; requestId: string }) => {
      if (op === "servicesPeek") return { ok: true, requestId, data: initial };
      await gate;
      return {
        ok: true,
        requestId,
        data: Object.fromEntries(
          ids.map((id) => [
            id,
            id === "42"
              ? initial["42"]
              : id === "47"
                ? freshEmpty
                : id === "48"
                  ? { stale: true, until: 0 }
                  : view(id),
          ]),
        ),
      };
    },
  );
  vi.stubGlobal("chrome", { runtime: { id: "fixture", sendMessage } });
  const sales = new SalesOverlays(new GameClient());
  sales.start();
  const settings = {
    ...defaults(),
    showSalesMedian: true,
    salesMedianAdjustment: -1,
    showSalesMyLastListing: false,
    showSalesLowestListing: false,
    salesDiscountEnabled: false,
  };
  try {
    sales.setSettings(settings);
    await vi.waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          op: "servicesPeek",
          ids: ["42", "43", "44", "45", "46", "47", "48", "49"],
        }),
      ),
    );
    const relay = (source: "batch" | "draft", key: string) =>
      window.dispatchEvent(
        new MessageEvent("message", {
          source: window,
          origin: location.origin,
          data: { type: RELAY_SALE_BATCH, source, page: location.href, revision: 1, keys: [key] },
        }),
      );
    relay("batch", "50.v");
    relay("draft", "51.f");
    await vi.waitFor(() =>
      expect(sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          op: "servicesPeek",
          ids: ["50", "51"],
        }),
      ),
    );
    expect(input("Offscreen").value).toBe("12.00");
    const panel = document.querySelector("[data-kosmore-batch-prices]")!.shadowRoot!;
    [...panel.querySelectorAll("button")]
      .find((button) => button.textContent === "Median")!
      .click();
    await vi.waitFor(() => expect(input("Offscreen").value).toBe("20.5"));
    expect(input("Veil").value).toBe("12.00");
    input("Edited").value = "99";
    row("Removed").remove();
    release();
    await vi.waitFor(() => expect(input("Veil").value).toBe("7.5"));
    expect(input("Plain").value).toBe("5.5");
    expect(input("Full").value).toBe("20.5");
    expect(row("Plain").textContent).toContain("Median (cached)");
    expect(row("Empty").textContent).toContain("No Median available");
    expect(row("Failed").textContent).toContain("Could not load Median");
    expect(input("Empty").value).toBe("12.00");
    expect(input("Failed").value).toBe("12.00");
    expect(input("Edited").value).toBe("99");
    expect(input("Locked").value).toBe("12.00");
    expect(row("Locked").querySelector("[data-kosmore-sales-warning]")).toBeNull();
    input("Plain").value = "10";
    const overlay = row("Plain").querySelector("[data-kosmore-sales-overlay]")!.shadowRoot!;
    overlay.querySelector<HTMLButtonElement>('button[aria-label^="Median:"]')!.click();
    expect(input("Plain").value).toBe("5.5");
    expect(
      sendMessage.mock.calls.filter(([m]) => m.op === "servicesRead").map(([m]) => m.ids),
    ).toEqual([
      ["42", "43", "44", "45", "47", "48", "49"],
      ["50", "51"],
    ]);
    expect(document.body.dataset.submitted).toBeUndefined();
  } finally {
    release();
    sales.setSettings({ ...settings, salesOverlaysEnabled: false });
    history.replaceState(null, "", "/collection");
    vi.unstubAllGlobals();
  }
});
