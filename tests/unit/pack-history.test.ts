import { describe, expect, it } from "vitest";
import { openingPayload, parseAction, recapIds, historyImage } from "../../src/shared/pack-history";
import { OPENING, opening, COPY_A, COPY_B } from "../fixtures/data";

describe("pack action history", () => {
  it("retains opening IDs, repeated subjects, slot order, and copies across a batch", () => {
    const second = {
      id: COPY_A,
      cards: [
        {
          ...opening.cards[1],
          instanceId: OPENING,
          serial: 8,
          card: { name: "Second", fullArt: true },
        },
      ],
    };
    const packs = openingPayload({
      stopped: true,
      packs: [
        { ok: true, opening: { ...opening, cards: [...opening.cards].reverse() } },
        { ok: false, opening },
        { ok: true, opening: second },
      ],
    });
    const result = parseAction({ at: Date.now(), batch: true, packs });
    expect(result.ids).toEqual([OPENING, COPY_A]);
    expect(result.cards.map((c) => c.instanceId)).toEqual([COPY_A, COPY_B, OPENING]);
    expect(result.cards[2]).toMatchObject({
      serial: 8,
      name: "Second",
      variant: { fullArt: true },
    });
  });
  it("takes the single action ID from the POST and ignores failures", () => {
    expect(openingPayload({ ok: false }, OPENING)).toEqual([]);
    expect(openingPayload({ stopped: true, cards: opening.cards }, OPENING)).toEqual([]);
    const packs = openingPayload({ cards: opening.cards }, OPENING);
    expect(parseAction({ at: Date.now(), batch: false, packs }).ids).toEqual([OPENING]);
    expect(() =>
      parseAction({ at: Date.now(), batch: true, packs: [...packs, ...packs] }),
    ).toThrow();
  });
  it("only publishes matching recaps, excluding replay and held openings", () => {
    expect(
      recapIds("?id=" + COPY_A + "&batch=" + OPENING + "," + COPY_B + "&held=" + COPY_B),
    ).toEqual([OPENING]);
    expect(recapIds("?resume=" + OPENING)).toEqual([OPENING]);
    expect(recapIds("?id=" + OPENING + "&replay=1")).toEqual([]);
    expect(recapIds("?id=bad")).toEqual([]);
  });
  it("only loads matching Kosmora artwork", () => {
    expect(historyImage("42", "https://other.example/media/cards/42/card.webp")).toBeUndefined();
    expect(historyImage("42", "/media/cards/43/card.webp")).toBeUndefined();
    expect(historyImage("42", "/media/cards/42/image.webp")).toBe("/media/cards/42/image.webp");
  });
});
