import {
  HISTORY_LIMIT,
  type HistoryPage,
  type HistoryRequest,
  type PackAction,
} from "./shared/pack-history";
import { messageOf } from "./shared/types";

interface Stored extends PackAction {
  owner: string;
  keys: string[];
  pending: string[];
  state: "pending" | "complete";
}

function result<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

let database: Promise<IDBDatabase> | undefined;
function openDatabase() {
  if (!database) {
    const open = indexedDB.open("kosmore.pack-history", 1);
    open.onupgradeneeded = () => {
      const actions = open.result.createObjectStore("actions", { autoIncrement: true });
      actions.createIndex("ids", "ids", { multiEntry: true });
      actions.createIndex("opening", "keys", { unique: true, multiEntry: true });
      actions.createIndex("timeline", ["owner", "state", "at"]);
    };
    database = result(open).catch((error) => {
      database = undefined;
      throw error;
    });
  }
  return database;
}

// A transaction owns both the duplicate check and pruning, even across game tabs.
async function apply(store: IDBObjectStore, owner: string, request: HistoryRequest) {
  const opening = store.index("opening"),
    timeline = store.index("timeline");
  const key = (id: string) => owner + ":" + id;
  const range = (state: Stored["state"]) =>
    IDBKeyRange.bound([owner, state, 0], [owner, state, Number.MAX_SAFE_INTEGER]);
  async function trim(state: Stored["state"]) {
    const extra = (await result(timeline.count(range(state)))) - HISTORY_LIMIT;
    if (extra <= 0) return;
    for (const id of await result(timeline.getAllKeys(range(state), extra))) store.delete(id);
  }
  if (request.kind === "record") {
    const { action } = request;
    const keys = action.ids.map(key);
    if (
      (await Promise.all(keys.map((id) => result(opening.getKey(id))))).some(
        (id) => id !== undefined,
      )
    )
      return false;
    await result(
      store.add({ ...action, owner, keys, pending: action.ids, state: "pending" } satisfies Stored),
    );
    await trim("pending");
    return true;
  }
  if (request.kind === "complete") {
    const { ids, faces } = request;
    const id = await result(opening.getKey(key(ids[0])));
    if (id === undefined) return false;
    const action: Stored = await result(store.get(id));
    if (ids.some((i) => !action.ids.includes(i))) return false;
    // Lazy recap rendering can supply more thumbnails after the first visible summary.
    let changed = false;
    const visible = ids.flatMap((i) => action.cards.filter((c) => c.openingId === i));
    for (const [i, card] of visible.entries()) {
      const face = faces[i];
      if (!face || card.subjectId !== face.subjectId) continue;
      if (card.finishKnown === false) {
        card.variant = { veil: face.veil, fullArt: face.fullArt };
        delete card.finishKnown;
        changed = true;
      }
      if (card.variant.veil !== face.veil || card.variant.fullArt !== face.fullArt) continue;
      if (!card.name && face.name) {
        card.name = face.name;
        changed = true;
      }
      if (!card.image && face.image) {
        card.image = face.image;
        changed = true;
      }
      if (card.serial === undefined && face.serial !== undefined) {
        card.serial = face.serial;
        changed = true;
      }
    }
    const remaining = action.pending.filter((i) => !ids.includes(i));
    if (!changed && remaining.length === action.pending.length) return false;
    action.pending = remaining;
    if (!remaining.length) action.state = "complete";
    await result(store.put(action, id));
    if (!remaining.length) await trim("complete");
    return !remaining.length;
  }
  const count = await result(timeline.count(range("complete")));
  const index = Math.max(0, Math.min(request.index, count - 1));
  if (!count) return { count, index };
  const req = timeline.openCursor(range("complete"), "prev");
  let cursor = await result(req);
  if (index && cursor) {
    cursor.advance(index);
    cursor = await result(req);
  }
  if (!cursor) throw Error("Missing history entry.");
  const { at, batch, ids, cards }: Stored = cursor.value;
  return { count, index, action: { at, batch, ids, cards } } satisfies HistoryPage;
}

export async function packHistory(owner: string, request: HistoryRequest) {
  const db = await openDatabase();
  const tx = db.transaction("actions", request.kind === "read" ? "readonly" : "readwrite");
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? Error("Pack History was interrupted."));
  });
  const [value] = await Promise.all([apply(tx.objectStore("actions"), owner, request), done]);
  return value;
}

export function installPackHistory() {
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (
      !["packHistory", "packHistoryMatch"].includes(message?.op) ||
      sender.id !== chrome.runtime.id ||
      !sender.tab ||
      sender.frameId !== 0 ||
      !sender.url?.startsWith("https://kosmora.io/")
    )
      return false;
    if (message.op === "packHistoryMatch") {
      // Only existence is checked here. Reading or publishing still requires the verified owner.
      void openDatabase()
        .then((db) =>
          result(db.transaction("actions").objectStore("actions").index("ids").getKey(message.id)),
        )
        .then(
          (key) => respond(key !== undefined),
          () => respond(false),
        );
      return true;
    }
    if (typeof message.owner !== "string" || !/^[a-z0-9_]{1,24}$/.test(message.owner)) return false;
    void packHistory(message.owner, message.request).then(
      (data) => respond({ ok: true, data }),
      (error) => respond({ ok: false, error: messageOf(error) }),
    );
    return true;
  });
}
