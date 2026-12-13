import { request } from "../shared/messages";
import {
  CHECK_INTERVAL,
  compareRelease,
  nextReleaseCheck,
  releaseUrl,
  validReleaseTag,
  watchRelease,
  type ReleaseState,
} from "../shared/release";
import labelCss from "./kosmore-label.css?inline";
import { observePage } from "./page-changes";
import { button, el } from "./ui";

// The top border of .nr-foot is the divider immediately above Help.
const desktopAnchor = '.rail:has(a[href^="/u/"]) > .nr-foot';
const anchorSelector = [
  desktopAnchor,
  '.nv-more a[data-testid="nav-account"][href^="/u/"]',
  '.more-grid a.more-profile[href^="/u/"]',
].join(",");

function rowSibling(anchor: Element) {
  return anchor.matches(".nr-foot") ? anchor.previousElementSibling : anchor.nextElementSibling;
}

function navigationRow(openSettings: () => void, desktop: boolean) {
  const host = el("div");
  host.dataset.kosmoreRelease = "";
  // Use the game's utility-row padding, height and icon-to-label gap.
  if (desktop) host.classList.add("nr-util");
  const root = host.attachShadow({ mode: "open" });
  const style = el("style");
  style.textContent =
    labelCss +
    `
    :host { display:block; grid-column:1/-1; }
    .row { display:flex; justify-content:flex-end; align-items:center; gap:4px; }
    button { background:none; border:0; cursor:pointer; }
    .kosmore-label { padding-block:1px; }
    :host(.nr-util) .row { justify-content:flex-start; column-gap:inherit; height:100%; }
    :host(.nr-util) .kosmore-label { column-gap:inherit; height:100%; }
    :host(.nr-util) .kosmore-star { display:grid; place-items:center; inline-size:16px; }
    .update .kosmore-label, a { color:#ff7777; }
    .kosmore-label:is(:hover,:focus-visible) { color:#42efdc; }
    a { display:inline-grid; place-items:center; min-width:24px; min-height:24px; }
    a[hidden] { display:none; }
    :is(button,a):focus-visible { outline:2px solid currentColor; outline-offset:2px; }
  `;
  const row = el("div", "row");
  const label = button("", () => openSettings(), "kosmore-label");
  label.setAttribute("aria-label", "Open KosMore Settings");
  const star = el("span", "kosmore-star", "✦");
  star.setAttribute("aria-hidden", "true");
  label.append(star, "KosMore");
  const link = el("a");
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.hidden = true;
  link.innerHTML =
    '<svg width="15" height="15" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>';
  row.append(label, link);
  root.append(style, row);
  return {
    host,
    render(tag?: string) {
      const update =
        validReleaseTag(tag) && compareRelease(tag, chrome.runtime.getManifest().version) > 0;
      row.classList.toggle("update", update);
      link.hidden = !update;
      if (update) {
        link.href = releaseUrl(tag);
        link.title = "View KosMore " + tag.replace(/^v/, "") + " release";
        link.setAttribute("aria-label", link.title);
      } else link.removeAttribute("href");
    },
  };
}

export function startReleaseNavigation(openSettings: () => void) {
  // The More menu starts with the profile card. Share its grid cell so the
  // controls sit inside the card visually while remaining independent links.
  const railStyle = el(
    "style",
    "",
    `
    @media (width < 1024px) {
      :is(.nv-more > a[data-testid="nav-account"], .more-grid > a.more-profile):has(+ [data-kosmore-release]) {
        grid-area:1 / 1 / 2 / -1;
        padding-inline-end:112px;
      }
      :is(.nv-more > a[data-testid="nav-account"], .more-grid > a.more-profile) + [data-kosmore-release] {
        grid-area:1 / 1 / 2 / -1;
        place-self:end;
        margin-inline-end:10px;
        margin-block-end:4px;
        z-index:1;
      }
    }
  `,
  );
  document.head.append(railStyle);
  const rows = new Map<Element, ReturnType<typeof navigationRow>>();
  let state: ReleaseState = {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  let checking = false;
  let nextAttempt = 0;
  function schedule() {
    clearTimeout(timer);
    if (document.hidden || !rows.size || checking) return;
    const delay = Math.max(nextAttempt, nextReleaseCheck(state)) - Date.now();
    // A very distant rate-limit reset must not overflow the browser's timer.
    timer = setTimeout(check, Math.min(Math.max(delay, 0), 2_147_483_647));
  }
  async function check() {
    if (document.hidden || !rows.size || checking) return;
    if (nextReleaseCheck(state) > Date.now()) return schedule();
    checking = true;
    try {
      const result = await request<ReleaseState>({ op: "checkRelease" });
      nextAttempt = nextReleaseCheck(result);
    } catch {
      nextAttempt = Date.now() + CHECK_INTERVAL;
    } finally {
      checking = false;
      schedule();
    }
  }
  function mount() {
    const hadRows = rows.size > 0;
    for (const [anchor, row] of rows) {
      if (anchor.isConnected && anchor.matches(anchorSelector)) continue;
      row.host.remove();
      rows.delete(anchor);
    }
    for (const anchor of document.querySelectorAll(anchorSelector)) {
      const desktop = anchor.matches(".nr-foot");
      let row = rows.get(anchor);
      if (!row) {
        row = navigationRow(openSettings, desktop);
        row.render(state.tag);
        rows.set(anchor, row);
      }
      if (rowSibling(anchor) !== row.host)
        anchor.insertAdjacentElement(desktop ? "beforebegin" : "afterend", row.host);
    }
    if (hadRows !== rows.size > 0) schedule();
  }
  const unwatch = watchRelease((next) => {
    state = next;
    for (const row of rows.values()) row.render(next.tag);
    schedule();
  });
  const unobserve = observePage((changes) => {
    if (
      changes.full ||
      [...rows].some(
        ([anchor, row]) =>
          !anchor.isConnected || rowSibling(anchor) !== row.host || !anchor.matches(anchorSelector),
      ) ||
      changes.roots.some(
        (root) =>
          root.matches(anchorSelector) ||
          root.querySelector(anchorSelector) ||
          (root.closest(".rail") &&
            (root.matches('a[href^="/u/"]') || root.querySelector('a[href^="/u/"]'))),
      )
    )
      mount();
  });
  document.addEventListener("visibilitychange", schedule);
  mount();
  return () => {
    railStyle.remove();
    unobserve();
    unwatch();
    document.removeEventListener("visibilitychange", schedule);
    clearTimeout(timer);
    for (const row of rows.values()) row.host.remove();
    rows.clear();
  };
}
