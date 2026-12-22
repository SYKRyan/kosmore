import { afterEach, expect, it } from "vitest";
import { displayedOwnership, listingIsMine } from "../../src/kosmora/card-ownership";
import { resolveCard } from "../../src/kosmora/dom";
import { pricingValues } from "../../src/shared/pricing-card";
import { policyInputs } from "../../src/shared/policy-inputs";
import { defaults } from "../../src/shared/settings";
import { face } from "../fixtures/data";

afterEach(() => {
  document.body.replaceChildren();
  history.replaceState(null, "", "/");
});

function context(path: string, header = "") {
  history.replaceState(null, "", path);
  document.body.innerHTML = `<main>${header}${face()}</main>`;
  return resolveCard(document.querySelector(".kc-article")!)!;
}

it("resolves the player's surfaces independently from matching collection copies", () => {
  expect(displayedOwnership(context("/collection"))).toBe(true);
  const mine = context(
    "/albums/a",
    '<header class="alb-hero"><button data-testid="album-profile"></button></header>',
  );
  expect(displayedOwnership(mine)).toBe(true);
  expect(displayedOwnership(mine, "player", "visitor")).toBe(false);
  expect(displayedOwnership(context("/albums/b"), "player", "player")).toBe(true);
  expect(displayedOwnership(context("/albums/b"), "player", "visitor")).toBe(false);
  for (const [path, hero] of [
    ["albums", "alb-hero"],
    ["tomes", "tome-hero"],
  ]) {
    const view = context(
      "/" + path + "/a",
      `<header class="${hero}"><a href="/u/Player">Player</a></header>`,
    );
    expect(displayedOwnership(view, "player")).toBe(true);
    expect(displayedOwnership(view, "visitor")).toBe(false);
  }
  const profile = context(
    "/u/Player",
    '<div class="pf"><div class="pf-banner"><h1 class="pf-name">Player</h1></div></div>',
  );
  expect(displayedOwnership(profile, "player")).toBe(true);
  expect(displayedOwnership(profile, "visitor")).toBe(false);
  expect(displayedOwnership(context("/friends/player/collection"), "visitor")).toBe(false);
});

it("checks the listing badge rather than the subject name or a hidden label", () => {
  const tile = document.createElement("li");
  tile.innerHTML = '<span class="kc-name">Yours</span><div hidden><span>Yours</span></div>';
  expect(listingIsMine(tile)).toBe(false);
  tile.insertAdjacentHTML("beforeend", "<div><span> Yours </span></div>");
  expect(listingIsMine(tile)).toBe(true);
});

it("makes only IsMine binary and reads local copy evidence only when needed", () => {
  const target = context("/collection");
  const settings = defaults();
  const fields = new Set(["Card.IsMine"]);
  expect(displayedOwnership({ ...target, fromPackHistory: true })).toBeUndefined();
  expect(policyInputs(target, fields, false)).toMatchObject({ copy: true, market: false });
  expect(policyInputs({ ...target, isMine: false }, fields, false)).toMatchObject({
    copy: false,
    market: false,
    native: false,
  });
  expect(pricingValues(target, {}, settings)).toMatchObject({
    "Card.IsMine": false,
    "Card.IsInTrade": null,
  });
  expect(
    pricingValues({ ...target, isMine: false }, { isMine: true }, settings)["Card.IsMine"],
  ).toBe(false);
  expect(pricingValues(target, { isMine: true }, settings)["Card.IsMine"]).toBe(true);
});
