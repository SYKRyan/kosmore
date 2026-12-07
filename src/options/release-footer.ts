import { button, el } from "../content/ui";
import { headerIcon } from "../content/icons";
import { request } from "../shared/messages";
import {
  compareRelease,
  releaseUrl,
  validReleaseTag,
  watchRelease,
  type ReleaseState,
} from "../shared/release";

export function settingsReleaseControls() {
  const version = chrome.runtime.getManifest().version;
  let state: ReleaseState = {};
  let busy = false;
  let activeStatus: HTMLElement | undefined;
  function createView(iconOnly: boolean) {
    const host = el("div", "release-view");
    const check = button("", () => checkUpdates(status), "release-check");
    check.append(headerIcon("refresh", 14));
    const label = iconOnly ? undefined : el("span");
    if (label) check.append(label);
    function setLabel(text: string) {
      if (label) {
        label.textContent = text;
        check.removeAttribute("title");
      } else {
        check.setAttribute("aria-label", text);
        check.title = text;
      }
    }
    setLabel("Check for updates");
    const info = el("div", "release-info");
    const status = el("span", "release-status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "off");
    const link = el("a");
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    info.append(el("span", "release-version", "v" + version), status);
    host.append(info, check);
    return { host, setLabel, check, status, link };
  }
  const headerView = createView(true);
  const footerView = createView(false);
  const views = [headerView, footerView];
  async function checkUpdates(status: HTMLElement) {
    if (busy) return;
    activeStatus = status;
    busy = true;
    for (const view of views) {
      view.status.setAttribute("aria-live", view.status === activeStatus ? "polite" : "off");
      view.check.disabled = true;
      view.setLabel("Checking…");
      view.status.replaceChildren();
    }
    try {
      state = await request<ReleaseState>({ op: "checkRelease" });
    } catch {
      state = { ...state, failed: true };
    } finally {
      busy = false;
      for (const view of views) {
        view.check.disabled = false;
        view.setLabel("Check for updates");
      }
      render();
    }
  }
  function renderView({ status, link, check, setLabel }: ReturnType<typeof createView>) {
    if (status !== activeStatus) return;
    const tag = state.tag;
    status.replaceChildren();
    if (state.failed) {
      check.title = state.retryAt && state.retryAt > Date.now()
        ? "Try again after " + new Date(state.retryAt).toLocaleString()
        : "Couldn’t check for updates. Try again.";
      return;
    }
    setLabel("Check for updates");
    if (!validReleaseTag(tag)) return;
    if (compareRelease(tag, version) > 0) {
      link.href = releaseUrl(tag);
      link.textContent = "New version available";
      status.append(link);
    } else status.textContent = "Up to date";
  }
  function render() {
    if (!busy) views.forEach(renderView);
  }
  watchRelease((next) => {
    state = next;
    render();
  });
  const footer = el("footer", "bottom");
  footer.append(
    footerView.host,
    el(
      "p",
      "",
      "Settings stay in this browser. Card and market data come from Kosmora.",
    ),
  );
  return { header: headerView.host, footer };
}
