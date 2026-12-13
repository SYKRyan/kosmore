import { isCollectionPage } from "../kosmora/dom";

/** Track the next screen of rendered cards only after the user starts scrolling. */
export class CollectionLookAhead {
  private observer?: IntersectionObserver;
  private nearby = new Set<HTMLElement>();
  private href = location.href;
  private y = window.scrollY;
  private direction = 0;
  private height = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private idle?: number;
  private sent = "";

  constructor(
    private enabled: () => boolean,
    private roots: () => Iterable<HTMLElement>,
    private idOf: (root: HTMLElement) => string | undefined,
    private send: (ids: string[]) => void,
  ) {}

  start() {
    window.addEventListener("scroll", this.onScroll, { passive: true });
    window.addEventListener("pagehide", () => this.reset());
    document.addEventListener("visibilitychange", () => this.reset());
    const filterChanged = (event: Event) => {
      if (this.direction && event.target instanceof Element && event.target.matches("input,select"))
        this.reset();
    };
    document.addEventListener("input", filterChanged, true);
    document.addEventListener("change", filterChanged, true);
  }

  observe(root: HTMLElement) {
    this.observer?.observe(root);
  }
  remove(root: HTMLElement) {
    this.observer?.unobserve(root);
    // A grid replacement can change the filter without changing the URL.
    if (this.nearby.delete(root)) this.reset();
  }
  checkRoute() {
    if (this.href !== location.href) this.reset();
  }
  reset() {
    this.observer?.disconnect();
    this.observer = undefined;
    this.nearby.clear();
    clearTimeout(this.timer);
    if (this.idle !== undefined) cancelIdleCallback(this.idle);
    this.idle = undefined;
    if (this.sent) this.send([]);
    this.sent = "";
    this.direction = 0;
    this.href = location.href;
    this.y = window.scrollY;
  }

  private onScroll = () => {
    if (!isCollectionPage() || document.hidden || !this.enabled()) return;
    if (this.href !== location.href) return this.reset();
    const direction = Math.sign(window.scrollY - this.y);
    this.y = window.scrollY;
    if (!direction) return;
    if (direction !== this.direction || innerHeight !== this.height) {
      this.reset();
      this.direction = direction;
      this.height = innerHeight;
      this.observer = new IntersectionObserver(
        (records, observer) => {
          if (this.observer !== observer) return;
          for (const record of records) {
            const root = record.target as HTMLElement;
            if (record.isIntersecting) this.nearby.add(root);
            else this.nearby.delete(root);
          }
          this.schedule();
        },
        {
          rootMargin:
            direction > 0 ? `0px 0px ${innerHeight}px 0px` : `${innerHeight}px 0px 0px 0px`,
        },
      );
      for (const root of this.roots()) this.observer.observe(root);
    }
    this.schedule();
  };

  private schedule() {
    clearTimeout(this.timer);
    if (this.idle !== undefined) cancelIdleCallback(this.idle);
    this.timer = setTimeout(() => {
      this.idle = requestIdleCallback(() => {
        this.idle = undefined;
        if (this.href !== location.href || document.hidden || !this.enabled()) return this.reset();
        const ids = new Set<string>();
        for (const root of this.nearby) {
          if (!root.isConnected) continue;
          const rect = root.getBoundingClientRect();
          const ahead =
            this.direction > 0
              ? rect.top >= innerHeight && rect.top < innerHeight * 2
              : rect.bottom <= 0 && rect.bottom > -innerHeight;
          if (!ahead || rect.width <= 0 || rect.height <= 0) continue;
          const id = this.idOf(root);
          if (id) ids.add(id);
          if (ids.size === 100) break;
        }
        const key = [...ids].join(",");
        if (this.sent === key) return;
        this.sent = key;
        this.send([...ids]);
      });
    }, 100);
  }
}
