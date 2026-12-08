import { PIP_SIZE, WINDOW_PAGE } from "../shared/tooltip-window";

type Size = { width: number; height: number };
type PictureInPictureAPI = { requestWindow(options: Size): Promise<Window> };

export class TooltipPictureInPicture {
  private size?: Size;
  private current?: { window: Window; instance: string };

  constructor() {
    const update = (value?: Size) => {
      this.size =
        value &&
        Number.isInteger(value.width) &&
        value.width > 0 &&
        Number.isInteger(value.height) &&
        value.height > 0
          ? value
          : undefined;
    };
    void chrome.storage.local
      .get(PIP_SIZE)
      .then((saved) => update(saved[PIP_SIZE] as Size));
    chrome.storage.local.onChanged.addListener((changes) => {
      if (changes[PIP_SIZE]) update(changes[PIP_SIZE].newValue as Size);
    });
    chrome.runtime.onMessage.addListener((message, sender, reply) => {
      if (
        sender.id !== chrome.runtime.id ||
        !this.current ||
        message.instance !== this.current.instance
      )
        return;
      if (message.op === "tooltipPipClose") this.current.window.close();
      else if (message.op === "tooltipPipStatus")
        reply(!this.current.window.closed);
    });
  }

  focusExisting() {
    if (!this.current || this.current.window.closed) return false;
    this.current.window.focus();
    return true;
  }

  async open(size: Size, instance: string) {
    const api = (
      window as Window & { documentPictureInPicture?: PictureInPictureAPI }
    ).documentPictureInPicture;
    if (!api)
      throw new Error(
        "Picture-in-Picture is unavailable in this browser. Choose Window in Hover Tooltip settings.",
      );
    // requestWindow must run directly in the pop-out button's user gesture.
    const pip = await api.requestWindow(
      this.size ?? { width: size.width, height: size.height },
    );
    this.current = { window: pip, instance };
    const doc = pip.document;
    doc.title = "KosMore · Card tooltip";
    doc.body.style.cssText = "margin:0;background:#17112c";
    const frame = doc.createElement("iframe");
    frame.title = "KosMore card tooltip";
    frame.style.cssText =
      "position:fixed;inset:0;width:100%;height:100%;border:0";
    frame.src = chrome.runtime.getURL(WINDOW_PAGE);
    const origin = new URL(frame.src).origin;
    // Keep the session credential out of the page DOM and URL.
    pip.addEventListener("message", (event) => {
      if (event.origin !== origin || event.source !== frame.contentWindow)
        return;
      if (event.data === "kosmore.tooltip.ready")
        frame.contentWindow?.postMessage({ tooltipInstance: instance }, origin);
      if (event.data === "kosmore.tooltip.close") pip.close();
    });
    const remember = () => {
      if (
        pip.innerWidth &&
        pip.innerHeight &&
        this.current?.instance === instance
      ) {
        this.size = { width: pip.innerWidth, height: pip.innerHeight };
        void chrome.storage.local.set({ [PIP_SIZE]: this.size });
      }
    };
    let timer: ReturnType<typeof setTimeout>;
    const closeOnNavigation = () => pip.close();
    window.addEventListener("pagehide", closeOnNavigation);
    pip.addEventListener("resize", () => {
      clearTimeout(timer);
      timer = setTimeout(remember, 100);
    });
    pip.addEventListener(
      "pagehide",
      () => {
        window.removeEventListener("pagehide", closeOnNavigation);
        clearTimeout(timer);
        remember();
        if (this.current?.instance === instance) this.current = undefined;
        void chrome.runtime
          .sendMessage({ op: "tooltipPipClosed", instance })
          .catch(() => {});
      },
      { once: true },
    );
    doc.body.append(frame);
    frame.focus();
    return pip;
  }
}
