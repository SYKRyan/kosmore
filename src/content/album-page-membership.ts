import { resolveCard } from "../kosmora/dom";
import type { GameClient } from "../kosmora/client";
import { affected, type PageChanges } from "./page-changes";

const albumPath = /^\/albums\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i;

interface BinderView {
  album: string;
  observedAt: number;
  seen: Set<string>;
  accountVersion: number;
}

export class AlbumPageMembership {
  private view?: BinderView;
  private snapshots = new WeakMap<Element, BinderView>();
  private accountVersion = 0;
  private grid?: Element;

  constructor(private client: GameClient) {}

  accountChanged() {
    this.accountVersion++;
    this.view = undefined;
  }

  scan(enabled: boolean, changes?: PageChanges) {
    const album = enabled && albumPath.exec(location.pathname)?.[1];
    if (!album) {
      this.view = undefined;
      this.grid = undefined;
      return;
    }
    if (this.view?.album !== album) this.view = undefined;
    // The owner's binder has management controls. The public album, preview fan
    // and Add Cards dialog use different surfaces.
    const grid = document.querySelector("ul.binder-grid.col-grid-select");
    if (
      !grid ||
      grid.closest("dialog,[role=dialog]") ||
      !document.querySelector('.alb-hero [data-testid="album-profile"]')
    )
      return;
    const snapshot = this.snapshots.get(grid);
    if (snapshot && (snapshot.album !== album || snapshot.accountVersion !== this.accountVersion))
      return;
    const sameGrid = this.grid === grid && this.view === snapshot;
    this.grid = grid;
    const view = (this.view = snapshot ??
      this.view ?? {
        album,
        observedAt: Date.now(),
        seen: new Set(),
        accountVersion: this.accountVersion,
      });
    this.snapshots.set(grid, view);
    if (sameGrid && changes && !affected(grid, changes)) return;
    const ids: string[] = [];
    const roots =
      sameGrid && changes && !changes.full && !changes.roots.some((root) => root.contains(grid))
        ? changes.roots.filter((root) => grid.contains(root))
        : [grid];
    const faces = new Set<Element>();
    for (const root of roots) {
      const face = root.closest(".kc-article");
      if (face) faces.add(face);
      else for (const child of root.querySelectorAll(".kc-article")) faces.add(child);
    }
    for (const face of faces) {
      if (face.closest("dialog,[role=dialog],.pick-grid")) continue;
      const id = resolveCard(face)?.subjectId;
      if (id && !view.seen.has(id)) {
        ids.push(id);
        view.seen.add(id);
      }
    }
    if (!ids.length) return;
    // A filtered or paged binder is still the same snapshot. Repainting old
    // rows must never supersede a subsequent removal in this or another tab.
    void this.client
      .observeAlbumPage(album, ids, view.observedAt, () => this.view === view)
      .catch(() => {
        for (const id of ids) view.seen.delete(id);
      });
  }
}
