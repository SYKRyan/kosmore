import { formatKosmo } from "../kosmora/contracts";
import { contextKey } from "../kosmora/dom";
import { ApiError, type GameClient } from "../kosmora/client";
import { eligibleListing, type Candidate } from "../kosmora/overlay-listings";
import { decimalMicros, SALE_MINIMUMS, type SaleRarity } from "../shared/sales-prices";
import { FINISH_LABEL, messageOf, type CardContext, type OwnedCopy } from "../shared/types";
import type { SalesOverlays } from "./sales-overlays";
import { headerIcon, cardIcon } from "./icons";
import { button, el } from "./ui";
import css from "./relist.css?inline";

export interface RelistOptions {
  row: Candidate;
  context: CardContext;
  account: string;
  signal: AbortSignal;
  close: () => void;
}

const money = (amount: string) => formatKosmo(amount) + " Kosmo";

export function openRelist(
  client: GameClient,
  overlays: SalesOverlays,
  { row, context, account, signal, close }: RelistOptions,
) {
  const url = location.href;
  const valid = () =>
    !signal.aborted && url === location.href && client.displayAccount?.key === account;
  const host = el("div");
  host.setAttribute("data-kosmore-card-actions", "");
  host.setAttribute("data-kosmore-relist", "");
  const shadow = host.attachShadow({ mode: "open" }),
    dialog = el("dialog"),
    header = el("header"),
    title = el("h2", "", "Cancel & relist"),
    exit = button("", close, "close"),
    main = el("main"),
    status = el("p", "status"),
    footer = el("footer");
  title.id = "relist-title";
  dialog.setAttribute("aria-labelledby", title.id);
  status.setAttribute("role", "status");
  exit.setAttribute("aria-label", "Close");
  exit.append(headerIcon("close", 20));
  header.append(cardIcon("trade", 20), title, exit);
  const identity = el("div", "identity");
  identity.append(
    el("strong", "", context.name),
    el(
      "span",
      "",
      [FINISH_LABEL[row.finish], row.serial && "#" + row.serial].filter(Boolean).join(" · "),
    ),
  );
  dialog.append(header, identity, main, status, footer);
  shadow.append(el("style", "", css), dialog);
  document.body.append(host);
  host.onclick = (event) => event.stopPropagation();
  const route = new MutationObserver(() => {
    if (!host.isConnected || !valid()) close();
  });
  route.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("pagehide", close, { signal });
  window.addEventListener(
    "popstate",
    () => {
      if (!valid()) close();
    },
    { signal },
  );
  signal.addEventListener(
    "abort",
    () => {
      route.disconnect();
      dialog.close();
      host.remove();
    },
    { once: true },
  );
  dialog.oncancel = (event) => {
    event.preventDefault();
    if (!exit.disabled) close();
  };
  function busy(text: string) {
    exit.disabled = true;
    main.inert = true;
    footer.replaceChildren();
    status.textContent = text;
    dialog.focus({ preventScroll: true });
  }
  function notice(text: string, retry?: HTMLButtonElement) {
    exit.disabled = false;
    main.inert = false;
    main.replaceChildren();
    status.textContent = text;
    const done = button("Close", close);
    footer.replaceChildren(done);
    if (retry) footer.append(retry);
    done.focus({ preventScroll: true });
  }
  async function checkCopy() {
    if (!valid()) return;
    busy("Checking the returned copy…");
    try {
      const { copy, rarity } = await client.relistCopy(row, account, signal);
      if (valid())
        edit(copy, Object.hasOwn(SALE_MINIMUMS, rarity) ? (rarity as SaleRarity) : context.rarity);
    } catch (error) {
      if (valid()) notice(messageOf(error), button("Recheck copy", checkCopy, "primary"));
    }
  }
  async function cancel() {
    if (!valid() || exit.disabled) return;
    busy("Checking auction…");
    try {
      if (!eligibleListing(row)) throw Error("The auction changed. Check the current listing.");
      await client.endListing(row, context.name, account, signal, valid);
    } catch (error) {
      if (valid()) notice(messageOf(error));
      return;
    }
    if (!valid()) return;
    title.textContent = "Auction canceled";
    main.replaceChildren();
    await checkCopy();
  }
  main.append(
    el("p", "prices", "Your listing · " + money(row.startPrice) + " · 0 bids"),
    el("p", "", "Ends " + new Date(row.endsAt).toLocaleString()),
    el(
      "p",
      "prompt",
      "End this auction now? You’ll choose a new price and duration here. Closing after cancellation leaves the card unlisted.",
    ),
  );
  footer.append(button("Keep auction", close), button("Confirm relist", cancel, "danger"));
  dialog.showModal();

  function edit(copy: OwnedCopy, rarity?: SaleRarity) {
    title.textContent = "Relist card";
    exit.disabled = main.inert = false;
    const label = el("label", "price"),
      input = el("input"),
      durations = el("div", "durations"),
      review = button("Review listing", showReview, "primary"),
      editor = el("section"),
      summary = el("section", "summary"),
      problem = el("p", "error");
    input.inputMode = "decimal";
    input.autocomplete = "off";
    input.dataset.testid = "sell-start";
    input.setAttribute("aria-label", "Starting price");
    input.value = formatKosmo(row.startPrice).replaceAll(",", "");
    input.readOnly = copy.exclusive === true;
    label.append(el("span", "", input.readOnly ? "Fixed price" : "Starting price"), input, "Kosmo");
    durations.setAttribute("role", "group");
    durations.setAttribute("aria-label", "Duration and listing fee");
    editor.append(label, el("h3", "", "Duration and listing fee"), durations);
    problem.setAttribute("role", "alert");
    main.replaceChildren(problem, editor, summary);
    const card = {
      ...context,
      anchor: input,
      copyId: copy.id,
      variant: copy.variant,
      rarity,
      numberOne: copy.numberOne ?? copy.serial === 1,
    };
    overlays.mountRelist(
      { input, after: label, context: card, key: contextKey(card), rarity, copyId: copy.id },
      signal,
    );
    let quote: AbortController | undefined,
      timer: ReturnType<typeof setTimeout> | undefined,
      selected: number | undefined,
      offer: { startPrice: string; durationHours: number; expectedFee: string } | undefined;
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    function updateQuote() {
      clearTimeout(timer);
      quote?.abort();
      offer = undefined;
      review.disabled = true;
      durations.replaceChildren();
      const amount = decimalMicros(input.value.trim());
      if (amount === undefined || amount < 1_000_000n) {
        status.textContent = "Enter at least 1 Kosmo with up to six decimal places.";
        return;
      }
      status.textContent = "Checking fees…";
      const startPrice = String(amount);
      quote = new AbortController();
      const request = AbortSignal.any([signal, quote.signal]);
      timer = setTimeout(async () => {
        try {
          const fees = await client.listingQuote(copy.id, startPrice, request);
          if (request.aborted || !valid()) return;
          status.textContent = "";
          for (const fee of fees) {
            const choice = button("", choose);
            choice.append(
              el("strong", "", fee.durationHours + "h"),
              el("small", "", money(fee.expectedFee)),
            );
            choice.setAttribute("aria-pressed", "false");
            durations.append(choice);
            function choose() {
              if (request.aborted) return;
              selected = fee.durationHours;
              offer = { startPrice, ...fee };
              for (const item of durations.children)
                item.setAttribute("aria-pressed", String(item === choice));
              review.disabled = false;
            }
            if (selected === fee.durationHours) choose();
          }
        } catch (error) {
          if (request.aborted || !valid()) return;
          status.textContent = messageOf(error);
          durations.append(button("Retry fees", updateQuote));
        }
      }, 350);
    }
    function showEditor() {
      title.textContent = "Relist card";
      input.disabled = false;
      summary.hidden = true;
      editor.hidden = false;
      footer.replaceChildren(button("Close", close), review);
      input.focus({ preventScroll: true });
      input.select();
    }
    function showReview() {
      if (!valid() || !offer || review.disabled) return;
      const final = offer;
      problem.textContent = "";
      input.disabled = true;
      title.textContent = "Review listing";
      editor.hidden = true;
      summary.hidden = false;
      summary.replaceChildren(
        el("p", "prices", money(final.startPrice) + " · " + final.durationHours + "h"),
        el("p", "", "Listing fee · " + money(final.expectedFee)),
      );
      const warning = label.querySelector("[data-kosmore-sales-warning]");
      if (warning) summary.append(warning.cloneNode(true));
      const back = button("Edit", showEditor);
      footer.replaceChildren(
        back,
        button(
          "Put card on sale",
          async () => {
            if (!valid() || exit.disabled || final !== offer) return;
            busy("Verifying and listing this copy…");
            try {
              await client.relist(row, account, final, signal);
              if (!valid()) return;
              title.textContent = "Card relisted";
              notice(money(final.startPrice) + " · " + final.durationHours + "h");
            } catch (error) {
              if (!valid()) return;
              if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
                exit.disabled = main.inert = false;
                showEditor();
                updateQuote();
                problem.textContent =
                  messageOf(error) + " Review the price and fees before trying again.";
              } else notice(messageOf(error));
            }
          },
          "primary",
        ),
      );
      back.focus({ preventScroll: true });
    }
    input.oninput = updateQuote;
    showEditor();
    updateQuote();
  }
}
