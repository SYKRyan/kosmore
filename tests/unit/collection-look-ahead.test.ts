import { afterEach, expect, it, vi } from "vitest";
import { CollectionLookAhead } from "../../src/content/collection-look-ahead";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/collection");
});

it("drops queued warming on a filter, route, direction or visibility change", () => {
  vi.useFakeTimers();
  let idle: IdleRequestCallback | undefined;
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) => {
    idle = callback;
    return 1;
  });
  vi.stubGlobal("cancelIdleCallback", () => {
    idle = undefined;
  });
  let intersect!: () => void;
  const root = document.createElement("article");
  const filter = document.createElement("input");
  document.body.append(root, filter);
  vi.spyOn(root, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, innerHeight + 10, 100, 100),
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: IntersectionObserverCallback) {
        const rect = root.getBoundingClientRect();
        intersect = () =>
          callback(
            [
              {
                target: root,
                isIntersecting: true,
                boundingClientRect: rect,
                intersectionRect: rect,
                rootBounds: null,
                intersectionRatio: 1,
                time: 0,
              },
            ],
            this as unknown as IntersectionObserver,
          );
      }
      observe() {}
      disconnect() {}
    },
  );
  const send = vi.fn();
  const warm = new CollectionLookAhead(
    () => true,
    () => [root],
    () => "42",
    send,
  );
  warm.start();
  const scroll = (distance: number) => {
    vi.stubGlobal("scrollY", scrollY + distance);
    window.dispatchEvent(new Event("scroll"));
    intersect();
    vi.advanceTimersByTime(150);
  };
  const reset = [
    () => filter.dispatchEvent(new Event("input", { bubbles: true })),
    () => {
      history.pushState(null, "", "/collection?filter=rare");
      warm.checkRoute();
    },
    () => document.dispatchEvent(new Event("visibilitychange")),
    () => {
      vi.stubGlobal("scrollY", scrollY - 1);
      window.dispatchEvent(new Event("scroll"));
    },
  ];
  for (const change of reset) {
    scroll(10);
    expect(idle).toBeTypeOf("function");
    change();
    expect(idle).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  }
  scroll(10);
  idle!({} as IdleDeadline);
  expect(send).toHaveBeenLastCalledWith(["42"]);
  filter.dispatchEvent(new Event("change", { bubbles: true }));
  expect(send).toHaveBeenLastCalledWith([]);
});
