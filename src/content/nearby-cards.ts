import { request } from "../shared/messages";
import { validCardId } from "../shared/services";
import { resolveCard } from "../kosmora/dom";
function nearbyId(node: HTMLElement) {
  const id = node
    .querySelector("img.kc-img")
    ?.getAttribute("src")
    ?.match(/\/media\/cards\/(\d+)\//)?.[1];
  return validCardId(id) ? id : resolveCard(node)?.subjectId;
}

/** A bounded window of rendered cards. Never page the game to find candidates. */
export function nearbyCards() {
  let y = window.scrollY,
    direction = 1,
    last = "",
    sent = 0,
    frame = 0;
  let available: string[] = [];
  const clear = () => {
    available = [];
    if (!last) return;
    last = "";
    void request({ op: "servicesNearby", ids: [] }).catch(() => {});
  };
  window.addEventListener("pagehide", clear);
  document.addEventListener("visibilitychange", clear);
  document.addEventListener("change", clear, true);
  document.addEventListener("input", clear, true);
  (window as Window & { navigation?: EventTarget }).navigation?.addEventListener(
    "currententrychange",
    clear,
  );
  window.addEventListener(
    "scroll",
    () => {
      const next = window.scrollY;
      if (next !== y && Math.sign(next - y) !== direction) {
        direction = -direction;
        clear();
      }
      y = next;
    },
    { passive: true },
  );
  return (ids: string[]) => {
    if (!ids.length) {
      clear();
      return;
    }
    if (document.hidden) return;
    if (!available.length) {
      const demanded = new Set(ids);
      const cards = document.querySelectorAll<HTMLElement>(".kc-article:not([hidden], [hidden] *)");
      let pivot = -1;
      const candidates = new Set<string>();
      for (let i = 0; i < cards.length; i++) {
        const id = nearbyId(cards[i]);
        if (id && demanded.has(id)) {
          pivot = i;
          break;
        }
      }
      if (pivot < 0) return;
      for (const step of [direction, -direction]) {
        for (let i = pivot; i >= 0 && i < cards.length && candidates.size < 200; i += step) {
          const id = nearbyId(cards[i]);
          if (id) candidates.add(id);
        }
      }
      available = [...candidates];
      if (!frame)
        frame = requestAnimationFrame(() => {
          available = [];
          frame = 0;
        });
    }
    const signature = available.join(",");
    if (last === signature && Date.now() - sent < 30000) return;
    sent = Date.now();
    last = signature;
    void request({ op: "servicesNearby", ids: available }).catch(() => {});
  };
}
