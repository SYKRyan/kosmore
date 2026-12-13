// src/shared/diagnostics.ts
var e = [
	"collection views",
	"focus",
	"tooltip",
	"overlays",
	"copy verification",
	"albums",
	"pack inventory",
	"sales",
	"friends",
	"trade",
	"navigation"
], t = [
	"Display cache hits",
	"Merged reads",
	"Native 429",
	"Game 429",
	"Cooldown ms",
	"Suppressed reads",
	"Invalid JSON",
	"Failed responses",
	"Game response failures",
	"Game parsing failures",
	"Invalid observations",
	"Market missing",
	"Market age ms",
	"Private listings missing",
	"Private listings age ms",
	"Price recovery ms",
	"Still stale after validation",
	"Overlay ms",
	"Tooltip ms"
];
function n(e) {
	return [
		"/me/auctions",
		"/me/families",
		"/me",
		"/atlas/families",
		"/families",
		"/friends",
		"/albums",
		"/collection",
		"/talents3",
		"/openings",
		"/packs/inventory",
		"/packs",
		"/market",
		"/trade",
		"/gifts"
	].find((t) => e === t || e.startsWith(t + "/") || e.startsWith(t + "?")) ?? "other";
}
// src/diagnostics.ts
var r = {};
function i(e, t = 1, n = t) {
	if (!Number.isSafeInteger(t) || t <= 0 || !Number.isSafeInteger(n) || n < 0) return;
	let i = r[e] ??= {
		count: 0,
		total: 0
	};
	i.count = Math.min(2 ** 53 - 1, i.count + t), i.total = Math.min(2 ** 53 - 1, i.total + n);
}
function a() {
	chrome.runtime.onMessage.addListener((e, n, a) => {
		if (n.id !== chrome.runtime.id) return !1;
		if (e?.op === "performanceSamples" && n.frameId === 0 && n.tab && n.url?.startsWith("https://kosmora.io/")) {
			for (let n of t) {
				let t = e.samples?.[n];
				t && i(n, t.count, t.total);
			}
			a(!0);
		} else if (e?.op === "performanceReport" && n.url?.split(/[?#]/)[0] === chrome.runtime.getURL("options.html")) {
			e.reset && (r = {});
			let t = { ...r };
			for (let e of ["Still stale after validation", "Unchanged price validations"]) t[e] ??= {
				count: 0,
				total: 0
			};
			let n = [
				"fresh",
				"pending",
				"failed",
				"deferred"
			];
			for (let e of n) t["Visible prices · " + e] = {
				count: 0,
				total: 0
			};
			return chrome.tabs.query({ url: "https://kosmora.io/*" }).then(async (e) => {
				await Promise.allSettled(e.map(async (e) => {
					if (e.id === void 0) return;
					let r = await chrome.tabs.sendMessage(e.id, { op: "visiblePrices" }, { frameId: 0 });
					for (let e of n) Number.isSafeInteger(r?.[e]) && r[e] >= 0 && (t["Visible prices · " + e].count += r[e]);
				}));
			}).finally(() => a(t)), !0;
		}
		return !1;
	});
}
// src/shared/request-scheduler.ts
var o = {
	background: 0,
	foreground: 1,
	interactive: 2,
	action: 3
}, s = /* @__PURE__ */ new WeakMap();
function c(e, t) {
	return s.set(e, t), e;
}
function l(e) {
	return e && s.get(e) || "foreground";
}
var u = class {
	concurrency;
	queue = [];
	running = 0;
	backgroundRunning = 0;
	interactiveRunning = 0;
	hasInteractiveReads() {
		return this.interactiveRunning > 0 || this.queue.some((e) => e.priority === "interactive" || e.priority === "action");
	}
	constructor(e = 3) {
		this.concurrency = e;
	}
	promote(e, t = "foreground") {
		for (let n of this.queue) n.key === e && o[t] > o[n.priority] && (n.priority = t);
		this.pump();
	}
	expedite(e) {
		let t = this.queue.filter((t) => t.key === e);
		if (t.length) {
			for (let e of t) e.priority === "background" && (e.priority = "foreground");
			this.queue = [...t, ...this.queue.filter((t) => t.key !== e)], this.pump();
		}
	}
	promotePrefix(e, t = "foreground") {
		for (let n of this.queue) n.key.startsWith(e) && o[t] > o[n.priority] && (n.priority = t);
		this.pump();
	}
	run(e, t, n) {
		return new Promise((r, i) => {
			if (t.aborted) return i(t.reason);
			let a = () => {
				this.queue = this.queue.filter((e) => e !== o), i(t.reason);
			}, o = {
				key: e,
				priority: l(t),
				start: () => {
					t.removeEventListener("abort", a), this.running++;
					let e = o.priority === "background", s = o.priority === "interactive" || o.priority === "action";
					s && this.interactiveRunning++, e && this.backgroundRunning++, Promise.resolve().then(() => (t.throwIfAborted(), n())).then(r, i).finally(() => {
						this.running--, s && this.interactiveRunning--, e && this.backgroundRunning--, this.pump();
					});
				}
			};
			t.addEventListener("abort", a, { once: !0 }), this.queue.push(o), this.pump();
		});
	}
	pump() {
		for (; this.running < this.concurrency && this.queue.length;) {
			let e = this.queue.findIndex((e) => e.priority === "action"), t = e >= 0 ? e : this.queue.findIndex((e) => e.priority === "interactive"), n = t >= 0 ? t : this.queue.findIndex((e) => e.priority === "foreground");
			if (n < 0 && this.backgroundRunning >= Math.max(1, this.concurrency - 1)) return;
			this.queue.splice(n < 0 ? 0 : n, 1)[0].start();
		}
	}
}, d = "kosmore.nativeCooldown";
function f() {
	let t = new u(3), r = /* @__PURE__ */ new Map(), a = 0, o = 0, s = 0, l = 0, f = chrome.storage.session.get(d).then((e) => {
		let t = e[d];
		a = Math.max(a, t?.blocked ?? 0), o = Math.max(o, t?.optional ?? 0);
	});
	function p(e, t) {
		!Number.isSafeInteger(e) || e <= Date.now() || (t ? o = Math.max(o, e) : a = Math.max(a, e), i(t ? "Game 429" : "Native 429"), i("Cooldown ms", 1, e - Date.now()), f.then(() => chrome.storage.session.set({ [d]: {
			blocked: a,
			optional: o
		} })));
	}
	let m = (e) => e?.id === chrome.runtime.id && e.tab && e.frameId === 0 && e.url?.startsWith("https://kosmora.io/");
	chrome.runtime.onMessage.addListener((e, t, r) => m(t) ? (e?.op === "nativeLimit" && (p(e.until, e.game === !0), r(!0)), e?.op === "nativeWrite" && (i("Write · " + n(e.path)), f.then(() => r(a)), !0)) : !1), chrome.runtime.onConnect.addListener((u) => {
		if (u.name !== "native-read" || !m(u.sender)) return;
		let d, h = "";
		u.onDisconnect.addListener(() => {
			d && (d.peers.delete(u), d.peers.size && d.leader !== u || (r.get(h) === d && r.delete(h), d.controller.abort(), d.complete?.({ status: 0 })));
		}), u.onMessage.addListener((m) => {
			if (d) {
				d.leader === u && m.result ? d.complete?.(m.result) : (m.promote === "interactive" || m.promote === "foreground") && t.promote(h, m.promote);
				return;
			}
			let { path: g, account: _, action: v } = m;
			if (typeof g != "string" || g.length > 4096) return u.disconnect();
			let y = v ? "action" : m.priority === "interactive" ? "interactive" : m.priority === "background" ? "background" : "foreground", b = !!u.sender?.tab?.incognito;
			if (h = !v && _ ? JSON.stringify([
				b,
				_,
				g
			]) : String(++s), d = r.get(h), d) {
				d.peers.add(u), t.promote(h, y), i("Merged reads");
				return;
			}
			let x = d = {
				peers: /* @__PURE__ */ new Set([u]),
				controller: new AbortController()
			};
			r.set(h, x);
			let S = c(x.controller.signal, y);
			t.run(h, S, async () => {
				await f, S.throwIfAborted();
				let t = v ? a : Math.max(a, o);
				if (t > Date.now()) return i("Suppressed reads"), {
					status: 429,
					retryAt: t,
					startedAt: Date.now()
				};
				let r = x.leader = x.peers.values().next().value;
				l++, i("Concurrent reads", 1, l);
				let s = e.find((e) => e === m.feature) ?? (y === "interactive" ? "tooltip" : y === "background" ? "background" : "display");
				i(n(g) + " · " + s + (v ? " (action)" : ""));
				try {
					let e = await new Promise((e, t) => {
						let n = setTimeout(() => t(/* @__PURE__ */ Error("Native read timed out")), 18e3);
						x.complete = (t) => {
							clearTimeout(n), e(t);
						}, r.postMessage({ start: !0 });
					});
					return e.status === 429 && e.retryAt && p(e.retryAt, !1), e;
				} finally {
					l--;
				}
			}).catch(() => ({ status: 0 })).then((e) => {
				r.get(h) === x && r.delete(h);
				for (let t of x.peers) try {
					t.postMessage({ result: e });
				} catch {}
			});
		});
	});
}
// src/shared/sales-prices.ts
var p = {
	Common: 1,
	Uncommon: 1,
	Rare: 1,
	Epic: 20,
	Legendary: 100,
	Mythic: 500
}, m = 1000000n;
function h(e) {
	let t = e.match(/^(-?)(\d*)(?:\.(\d{0,6}))?$/);
	if (!t || !(t[2] || t[3])) return;
	let n = BigInt(t[2]) * m + BigInt((t[3] ?? "").padEnd(6, "0"));
	return t[1] ? -n : n;
}
function g(e) {
	let t = e.toLocaleString("en-US", {
		useGrouping: !1,
		maximumFractionDigits: 6
	});
	if (Number(t) === e) return h(t);
}
function _(e, t = 0) {
	return typeof e == "number" && Number.isFinite(e) && e > 0 && e >= t && g(e) !== void 0;
}
function v(e) {
	return e === 0 || _(e);
}
function y(e) {
	return typeof e == "number" && Number.isSafeInteger(e) && e >= 1;
}
function b(e) {
	if (typeof e != "number" || !Number.isFinite(e)) return;
	let t = h(String(e)), n = BigInt(2 ** 53 - 1);
	if (t !== void 0 && t >= -n && t <= n) return t;
}
function x(e) {
	return b(e) !== void 0;
}
var S = Object.keys({
	cardOverlaysEnabled: "Enable card overlays",
	showActiveAuctionsOverlay: "Show active auctions icon on cards",
	showLowestListingPriceOverlay: "Show lowest listed price",
	showAuctionBidCounts: "Show bid counts",
	showOnSaleOverlay: "Show For Sale label on cards",
	highlightLowestListings: "Highlight my lowest listings",
	warnUndercutListings: "Warn when my listing is undercut",
	showSaleHistoryOverlay: "Show sale history icon on cards",
	showLastSalePriceOverlay: "Show price",
	useMedianOverlayPrice: "Use median price",
	showFriendInterestOverlay: "Show interested friends icon on cards",
	showQuestOverlay: "Show quest icon on cards",
	showPriceWarning: "Show price warning",
	collectionShowPriceWarning: "Show in Collection",
	collectionWarningOmitMythic: "Exclude Mythics",
	showCustomHighlights: "Show Custom Highlights",
	collectionShowHighlights: "Show highlights in Collection"
});
function C(e) {
	return {
		...Object.fromEntries(S.map((t) => [t, e[t]])),
		collectionHighlightPolicy: e.collectionHighlightPolicy,
		collectionWarningThreshold: e.collectionWarningThreshold
	};
}
function w(e) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e) || !e.settings || typeof e.settings != "object") return;
	let t = {
		showCustomHighlights: !1,
		collectionShowHighlights: !1,
		collectionHighlightPolicy: "",
		...e.settings
	};
	if (typeof t.collectionHighlightPolicy == "string" && S.every((e) => typeof t[e] == "boolean") && v(t.collectionWarningThreshold)) return {
		enabled: e.enabled,
		settings: C(t)
	};
}
// src/shared/popup-layout.ts
var T = [
	"market",
	"history",
	"trade",
	"notes"
], E = {
	minWidth: 160,
	minHeight: 120
};
function D(e) {
	return T.some((t) => t === e);
}
var O = "kosmore.popup.", k = "kosmore.popupPin", A = "kosmore.friendPopup.";
function j(e) {
	if (!e || typeof e != "object") return null;
	let t = e;
	return [t.left, t.top].every((e) => typeof e == "number" && Number.isFinite(e) && e >= 0 && e <= 1e5) ? {
		left: Math.round(t.left),
		top: Math.round(t.top)
	} : null;
}
function M(e) {
	if (!e || typeof e != "object") return {
		pinned: !1,
		position: null
	};
	let t = e;
	return {
		pinned: t.pinned === !0,
		position: j(t.position),
		...D(t.tab) ? { tab: t.tab } : {}
	};
}
function N(e, t = E) {
	if (!e || typeof e != "object" || Array.isArray(e)) return !1;
	let n = e;
	return Object.keys(n).every((e) => [
		"pinned",
		"position",
		"width",
		"height",
		"tab"
	].includes(e)) && (n.tab === void 0 || D(n.tab)) && (n.pinned === void 0 || typeof n.pinned == "boolean") && (n.position === void 0 || j(n.position) !== null) && (n.width === void 0 || Number.isFinite(n.width) && n.width >= t.minWidth && n.width <= 1200) && (n.height === void 0 || Number.isFinite(n.height) && n.height >= t.minHeight && n.height <= 1600);
}
// src/shared/collection-tooltip-settings.ts
var ee = {
	enabled: "Enable card hover tooltips",
	tooltipTakesFocus: "Tooltip takes focus",
	closeTooltipWhenAddedToAlbum: "Close Unpinned Tooltips When Added to Album",
	applyCloseBehaviorToPinnedTooltips: "Also Close Pinned Tooltips",
	lockTooltipToBrowserZoom: "Lock to browser zoom",
	useOverlayButtonInsteadOfHover: "Use Overlay Button Instead of Hover",
	outsideClickClosesTooltipOnly: "Outside Click Closes Tooltip Only",
	fullScreenCenteredOnOpen: "Full Screen & Centered on Open"
}, P = {
	tooltipUiScale: [
		"UI scale (%)",
		20,
		200
	],
	hoverDelayMs: [
		"Hover delay (ms)",
		100,
		2e3
	],
	dismissDelayMs: [
		"Dismiss delay (ms)",
		0,
		3e4
	],
	popupWidth: [
		"Tooltip width (px)",
		E.minWidth,
		1200
	],
	popupHeight: [
		"Tooltip height (px)",
		E.minHeight,
		1600
	]
}, te = Object.keys(ee), ne = Object.keys(P);
function re(e) {
	return {
		...Object.fromEntries([...te, ...ne].map((t) => [t, e[t]])),
		popupPosition: j(e.popupPosition)
	};
}
function ie(e) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e)) return;
	let t = e.settings;
	if (t && te.every((e) => typeof t[e] == "boolean") && (t.popupPosition === null || j(t.popupPosition)) && ne.every((e) => {
		let [, n, r] = P[e];
		return Number.isInteger(t[e]) && t[e] >= n && t[e] <= r;
	})) return {
		enabled: e.enabled,
		settings: re(t)
	};
}
// src/shared/hotkeys.ts
var F = [
	{
		id: "home",
		label: "Home",
		path: "/home"
	},
	{
		id: "collection",
		label: "Collection",
		path: "/collection"
	},
	{
		id: "albums",
		label: "Albums",
		path: "/albums"
	},
	{
		id: "tomes",
		label: "Tomes",
		path: "/tomes"
	},
	{
		id: "families",
		label: "Families",
		path: "/families"
	},
	{
		id: "fusion",
		label: "Fusion",
		path: "/fusion"
	},
	{
		id: "gallery",
		label: "Gallery",
		path: "/gallery"
	},
	{
		id: "quests",
		label: "Quests",
		path: "/quests"
	},
	{
		id: "atlas",
		label: "Atlas",
		path: "/atlas"
	},
	{
		id: "social",
		label: "Social",
		path: "/social"
	},
	{
		id: "marketBuy",
		label: "Market",
		path: "/market"
	},
	{
		id: "marketAuctions",
		label: "My Auctions",
		path: "/market?tab=overview&view=auctions"
	},
	{
		id: "marketActivity",
		label: "My Activity",
		path: "/market?tab=overview&view=mine"
	},
	{
		id: "marketAlerts",
		label: "Alerts",
		path: "/market#kosmore-alerts"
	},
	{
		id: "talents",
		label: "Talents",
		path: "/talents"
	},
	{
		id: "packs",
		label: "Packs",
		path: "/packs"
	},
	{
		id: "history",
		label: "History",
		path: "/history"
	},
	{
		id: "pulsar",
		label: "Pulsar",
		path: "/games"
	},
	{
		id: "odyssey",
		label: "Odyssey",
		path: "/odyssey"
	},
	{
		id: "profile",
		label: "My Profile",
		path: null
	}
], I = [
	{
		id: "focusFirstCard",
		label: "Focus First Card"
	},
	{
		id: "focusLastCard",
		label: "Focus Last Card"
	},
	{
		id: "nextCard",
		label: "Next Card"
	},
	{
		id: "previousCard",
		label: "Previous Card"
	},
	{
		id: "skipOpening",
		label: "Skip Opening"
	},
	{
		id: "later",
		label: "Later"
	},
	{
		id: "nextPack",
		label: "Next Pack/Back to Packs"
	},
	{
		id: "dismissFoundPack",
		label: "Dismiss Found Pack"
	},
	{
		id: "seeCard",
		label: "See Card"
	},
	{
		id: "share",
		label: "Share"
	},
	{
		id: "home",
		label: "Home"
	}
], ae = [
	{
		id: "close",
		label: "Close Tooltip",
		help: "Escape always closes the tooltip, even when this shortcut is unset."
	},
	{
		id: "pin",
		label: "Pin/Unpin"
	},
	{
		id: "refresh",
		label: "Refresh"
	},
	{
		id: "sell",
		label: "Sell"
	},
	{
		id: "gift",
		label: "Gift"
	},
	{
		id: "trade",
		label: "Trade"
	},
	{
		id: "settings",
		label: "Settings"
	},
	{
		id: "listedFor",
		label: "Listed For"
	},
	{
		id: "marketTab",
		label: "Market Tab"
	},
	{
		id: "historyTab",
		label: "My Listing History Tab"
	},
	{
		id: "tradeTab",
		label: "Trade Tab"
	},
	{
		id: "notesTab",
		label: "Notes Tab"
	},
	{
		id: "cycleTabs",
		label: "Cycle Tabs"
	},
	{
		id: "previousTab",
		label: "Previous Tab"
	},
	{
		id: "nextTab",
		label: "Next Tab"
	}
];
function L(e, t = !1) {
	return typeof e == "string" && (/^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2]))$/.test(e) || t && /^(Arrow(?:Up|Down|Left|Right)|Home|End)$/.test(e));
}
function oe(e) {
	return `${e.ctrl}-${e.alt}-${e.shift}-${e.meta}-${e.code}`;
}
function se(e) {
	return e ? [
		...e.ctrl ? ["Ctrl"] : [],
		...e.alt ? ["Alt"] : [],
		...e.shift ? ["Shift"] : [],
		...e.meta ? ["Meta"] : [],
		e.code.replace(/^(Key|Digit)/, "").replace(/^Arrow/, "Arrow ")
	].join(" + ") : "Not set";
}
function R(e, t = {}, n = {}, r, i = {}, a = {}) {
	let o = /* @__PURE__ */ new Map(), s = ce([
		...F.map(({ id: t, label: n }) => ({
			label: n,
			shortcut: e[t]
		})),
		...I.map(({ id: e, label: n }) => ({
			label: `Pack Openings · ${n}`,
			shortcut: t[e]
		})),
		...ae.map(({ id: e, label: t }) => ({
			label: `Hover Tooltip · ${t}`,
			shortcut: i[e]
		}))
	], o);
	if (s) return s;
	for (let e of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
		let t = Object.hasOwn(n, e) ? n[e] : {}, i = ce([...Object.entries(t).map(([t, n]) => ({
			label: r?.get(t) ?? `Pinned album ${t} (${e})`,
			shortcut: n
		})), ...(Object.hasOwn(a, e) ? a[e].views : []).map((e) => ({
			label: "Collection View · " + e.name,
			shortcut: e.shortcut
		}))], new Map(o));
		if (i) return i;
	}
}
function ce(e, t) {
	for (let { label: n, shortcut: r } of e) {
		if (!r) continue;
		let e = oe(r), i = t.get(e);
		if (i) return `${i} and ${n} both use ${se(r)}. Choose a different shortcut or clear one.`;
		t.set(e, n);
	}
}
function le(e, t, n, r, i = {}) {
	if (!e || typeof e != "object") return {};
	let a = e, o = [
		...Object.values(n),
		...Object.values(r),
		...Object.values(i)
	].map(oe);
	return Object.fromEntries(Object.entries(t).flatMap(([e, t]) => {
		if (!Object.hasOwn(a, e)) return [];
		let n = pe(a[e], t.map((e) => ({
			id: e,
			label: e
		})), new Set(o));
		return Object.keys(n).length ? [[e, n]] : [];
	}));
}
function ue(e) {
	return pe(e, F);
}
function de(e, t) {
	return pe(e, I, new Set(Object.values(t).map(oe)), !0);
}
function fe(e, t, n) {
	return pe(e, ae, new Set([...Object.values(t), ...Object.values(n)].map(oe)), !0);
}
function pe(e, t, n = /* @__PURE__ */ new Set(), r = !1) {
	let i = {};
	if (!e || typeof e != "object") return i;
	let a = e;
	for (let e of t) {
		let t = a[e.id];
		if (!t || typeof t != "object") continue;
		let o = t;
		if (!L(o.code, r) || ![
			o.ctrl,
			o.alt,
			o.shift,
			o.meta
		].every((e) => typeof e == "boolean")) continue;
		let s = {
			code: o.code,
			ctrl: o.ctrl,
			alt: o.alt,
			shift: o.shift,
			meta: o.meta
		}, c = oe(s);
		n.has(c) || (n.add(c), i[e.id] = s);
	}
	return i;
}
// src/shared/collection-views.ts
var me = {
	1: "Only",
	hide: "Hide"
}, he = {
	duplicates: {
		only: "Doubles",
		none: "Single copy"
	},
	questAll: me,
	quest: me,
	veil: me,
	fullArt: me,
	modified: me,
	numberOne: me,
	status: {
		available: "Available",
		escrow: "For sale"
	},
	provenance: {
		welcome_opening: "Earned packs",
		paid_opening: "Bought packs",
		auction: "Auctions",
		black_market: "Black Market",
		fusion: "Fusion"
	},
	album: {
		none: "Not in an album yet",
		some: "In an album"
	},
	sort: {
		newest: "Newest",
		rarity: "Rarest",
		name: "A to Z",
		interest: "Most interest",
		median: "Median price"
	}
}, ge = [
	"Common",
	"Uncommon",
	"Rare",
	"Epic",
	"Legendary",
	"Mythic"
], _e = {
	sort: "Sort by",
	rarity: "Rarity",
	domain: "Domain",
	family: "Family",
	duplicates: "Copies",
	questAll: "Quest cards",
	quest: "Active quest cards",
	veil: "Shiny",
	fullArt: "Full art",
	modified: "Modified copies",
	numberOne: "#1 copies",
	status: "Status",
	provenance: "From",
	album: "Albums",
	q: "Search text"
}, ve = () => ({
	views: [],
	last: null
});
function ye(e, t) {
	return Object.hasOwn(e, t) ? e[t] : ve();
}
function be(e) {
	let t = {};
	for (let n of Object.keys(_e)) {
		let r = e[n];
		if (typeof r == "string" && r) {
			if (n === "rarity") {
				let e = ge.filter((e) => r.split(",").includes(e));
				e.length && e.length < ge.length && (t[n] = e.join(","));
			} else (n === "q" || ["domain", "family"].includes(n) && /^[\w.:-]{1,80}$/.test(r) || Object.hasOwn(he[n] ?? {}, r)) && (t[n] = r);
		}
	}
	return t;
}
function xe(e, t = !1) {
	let n = Object.create(null);
	if (e === void 0) return n;
	let r = () => {
		if (t) throw Error("Invalid saved Collection View.");
	};
	if (!e || typeof e != "object" || Array.isArray(e)) return r(), n;
	for (let [i, a] of Object.entries(e)) {
		if (!/^[a-z0-9_]{1,24}$/.test(i) || !Array.isArray(a?.views)) {
			r();
			continue;
		}
		let e = ve();
		for (let n of a.views) {
			if (!n || typeof n.id != "string" || !/^[\w-]{1,80}$/.test(n.id) || typeof n.name != "string" || !n.name.trim() || typeof n.enabled != "boolean" || typeof n.includeSearch != "boolean" || !n.filters || typeof n.filters != "object" || Array.isArray(n.filters) || e.views.some((e) => e.id === n.id)) {
				r();
				continue;
			}
			let i = be(n.filters);
			t && Object.keys(n.filters).some((e) => i[e] !== n.filters[e]) && r(), n.includeSearch || delete i.q;
			let a = {
				id: n.id,
				name: n.name.trim(),
				enabled: n.enabled,
				includeSearch: n.includeSearch,
				filters: i
			};
			if (n.icon !== void 0 && (typeof n.icon == "string" && /^[a-z0-9_]{1,100}$/.test(n.icon) ? a.icon = n.icon : r()), n.tooltip !== void 0) {
				let e = ie(n.tooltip);
				e ? a.tooltip = e : r();
			}
			if (n.overlays !== void 0) {
				let e = w(n.overlays);
				e ? a.overlays = e : r();
			}
			if (n.shortcut) {
				let e = n.shortcut;
				L(e.code) && [
					e.ctrl,
					e.alt,
					e.shift,
					e.meta
				].every((e) => typeof e == "boolean") ? a.shortcut = {
					code: e.code,
					ctrl: e.ctrl,
					alt: e.alt,
					shift: e.shift,
					meta: e.meta
				} : r();
			}
			e.views.push(a);
		}
		e.views.some((e) => e.id === a.last) ? e.last = a.last : a.last != null && r(), n[i] = e;
	}
	return n;
}
// src/shared/collection-write.ts
function Se(e) {
	return R(e.hotkeys, e.packOpeningHotkeys, e.pinnedAlbumHotkeys, void 0, e.hoverTooltipHotkeys, e.collectionViews);
}
function Ce(e, t) {
	return JSON.stringify(e) === JSON.stringify(t);
}
function we(e, t, n) {
	let r = (e) => new Map(e.map((e) => [e.id, e])), i = r(e.views), a = r(t.views), o = r(n.views);
	for (let e of /* @__PURE__ */ new Set([...i.keys(), ...a.keys()])) {
		let t = i.get(e), n = a.get(e);
		if (!Ce(t, n)) {
			if (!Ce(o.get(e), t) && !Ce(o.get(e), n)) throw Error("This view changed in another tab. Reopen the editor to use the latest version.");
			n ? o.set(e, n) : o.delete(e);
		}
	}
	let s = (e) => e.views.map((e) => e.id), c = Ce(s(e), s(t)) ? s(n) : s(t), l = [.../* @__PURE__ */ new Set([...c, ...o.keys()])].flatMap((e) => o.has(e) ? [o.get(e)] : []), u = e.last === t.last ? n.last : t.last;
	return {
		views: l,
		last: l.some((e) => e.id === u) ? u : null
	};
}
function Te(e, t) {
	if (!e.collectionViewsEnabled) throw Error("Collection Views is off.");
	if ("pin" in t) {
		if (typeof t.pin != "boolean") throw Error("Invalid pin setting.");
		e.collectionViewsPinned = t.pin;
		return;
	}
	let n = t.account, r = xe({ [n]: t.base }, !0)[n], i = xe({ [n]: t.edited }, !0)[n], a = we(r, i, ye(e.collectionViews, n));
	e.collectionViews = {
		...e.collectionViews,
		[n]: a
	};
	let o = Se(e);
	if (o) throw Error(o);
}
// src/kosmora/friends.ts
function Ee(e) {
	if (!Array.isArray(e)) throw Error("Card families are unavailable.");
	let t = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = z(n), r = B(e.id), i = B(e.name);
		if (!r || r.length > 200 || !i.trim() || i.length > 256) throw Error("Card family data is unfamiliar.");
		if (t.has(r) && t.get(r).name !== i) throw Error("Conflicting card families.");
		t.set(r, e.economic === !1 ? {
			id: r,
			name: i,
			economic: !1
		} : {
			id: r,
			name: i
		});
	}
	return [...t.values()];
}
// src/kosmora/contracts.ts
function z(e) {
	if (!e || typeof e != "object" || Array.isArray(e)) throw Error("Kosmora returned an unfamiliar response.");
	return e;
}
function B(e) {
	if (typeof e != "string") throw Error("Kosmora returned an unfamiliar text value.");
	return e;
}
function De(e) {
	if (typeof e != "number" || !Number.isSafeInteger(e) || e < 0) throw Error("Kosmora returned an unfamiliar count.");
	return e;
}
function Oe(e) {
	let t = B(e);
	if (!/^\d{1,18}$/.test(t)) throw Error("Invalid card identifier.");
	return BigInt(t).toString();
}
function V(e) {
	let t = B(e);
	if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(t)) throw Error("Invalid copy or album identifier.");
	return t;
}
function H(e) {
	let t = B(e);
	if (!/^\d+$/.test(t)) throw Error("Invalid market price.");
	return t;
}
function ke(e) {
	let t = B(e);
	if (!Number.isFinite(Date.parse(t))) throw Error("Invalid sale date.");
	return t;
}
function Ae(e) {
	return {
		veil: e.veil === !0,
		fullArt: !!e.fullArt
	};
}
function je(e) {
	let t = z(e), n = Oe(t.subjectId), r = t.interest ? z(t.interest) : void 0, i = t.popularity ? z(t.popularity) : void 0;
	if (!Array.isArray(t.copies)) throw Error("Owned copies are unavailable.");
	let a = new Set((Array.isArray(t.trades) ? t.trades : []).flatMap((e) => e && typeof e == "object" && typeof e.copy == "string" ? [e.copy.toLowerCase()] : [])), o = null;
	try {
		o = Ee(t.families);
	} catch {}
	return {
		subjectId: n,
		name: B(t.name),
		rarity: B(t.rarity),
		families: o,
		interested: r && typeof r.count == "number" ? De(r.count) : null,
		readership: i && typeof i.medianDailyViews == "number" && Number.isFinite(i.medianDailyViews) && i.medianDailyViews >= 0 ? i.medianDailyViews : null,
		readershipSource: i && typeof i.source == "string" ? i.source : void 0,
		copies: t.copies.map((e) => {
			let r = z(e);
			return {
				id: V(r.id),
				subjectId: n,
				state: B(r.state),
				auctionId: r.auction_id == null ? void 0 : V(r.auction_id),
				...Object.hasOwn(r, "inAlbum") ? { lockedInAlbum: !!r.inAlbum } : {},
				...typeof r.exclusive == "boolean" ? { exclusive: r.exclusive } : {},
				...Array.isArray(t.trades) && typeof r.id == "string" ? { inTrade: a.has(r.id.toLowerCase()) } : {},
				variant: Ae(r),
				...typeof r.veil != "boolean" && !r.fullArt && { finishKnown: !1 },
				serial: typeof r.serial == "number" ? r.serial : void 0,
				...typeof r.numberOne == "boolean" && { numberOne: r.numberOne },
				acquiredAt: typeof r.acquired_at == "string" ? r.acquired_at : void 0
			};
		})
	};
}
function Me(e, t) {
	let n = z(z(e).prices), r = De(n.count);
	if (n.days !== 30) throw Error("The market reporting window changed. History is unavailable until the integration is updated.");
	if (!Array.isArray(n.sales)) throw Error("Market history is unavailable.");
	let i = n.sales.map((e) => {
		let n = z(e);
		return {
			auctionId: V(n.auctionId),
			price: H(n.price),
			soldAt: ke(n.soldAt),
			...n.numberOne === !0 && { numberOne: !0 },
			finish: t
		};
	});
	return {
		finish: t,
		count: r,
		days: De(n.days),
		median: r ? H(n.median) : null,
		low: r ? H(n.low) : null,
		high: r ? H(n.high) : null,
		sales: i,
		complete: i.length === r
	};
}
function Ne(e) {
	let t = z(e), n = V(t.id);
	return Array.isArray(t.cards) ? t.cards.map((e) => {
		let t = z(e), r = t.card ? z(t.card) : {};
		return {
			openingId: n,
			...typeof t.veil != "boolean" && !r.fullArt && { finishKnown: !1 },
			...typeof t.serial == "number" && Number.isSafeInteger(t.serial) && { serial: t.serial },
			slot: De(t.slot),
			subjectId: Oe(t.subjectId),
			instanceId: V(t.instanceId),
			rarity: B(t.rarity),
			variant: {
				veil: t.veil === !0,
				fullArt: !!r.fullArt
			}
		};
	}) : [];
}
// src/shared/services.ts
var Pe = "kosmore.servicesConnectionChanged", U = (e) => typeof e == "string" && /^[1-9]\d{0,17}$/.test(e);
function Fe(e) {
	let t = new URL(e.trim());
	if (t.protocol !== "https:" && !(t.protocol === "http:" && ["localhost", "127.0.0.1"].includes(t.hostname)) || t.username || t.password || t.search || t.hash || /[?#]/.test(e) || ["kosmora.io", "developers.kosmora.io"].includes(t.hostname)) throw Error("Use HTTPS, or use HTTP with localhost or 127.0.0.1 for local testing.");
	return t.origin + t.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
}
function Ie(e) {
	let { protocol: t, hostname: n } = new URL(e);
	return `${t}//${n}/*`;
}
function Le(e) {
	if (e === "shiny") return "veil";
	if (e === "plain" || e === "fullart") return e;
	throw Error("Invalid card finish.");
}
function Re(e, t) {
	let n = z(e), r = z(n.card);
	if (r.id !== t) throw Error("Card ID mismatch.");
	let i = {};
	for (let e of [
		"plain",
		"shiny",
		"fullart"
	]) {
		let t = Le(e), r = z(z(n.sales)[e]), a = z(r.last30Days), o = r.lastSale === null ? void 0 : z(r.lastSale), s = z(n.history)[e];
		if (!Array.isArray(s)) throw Error("Daily history unavailable.");
		i[t] = {
			finish: t,
			days: 30,
			count: De(a.count),
			complete: !1,
			sales: [],
			low: r.low === null ? null : H(r.low),
			median: a.median === null ? null : H(a.median),
			high: r.high === null ? null : H(r.high),
			...o && { lastSale: {
				price: H(o.price),
				soldAt: ke(o.at),
				finish: t,
				numberOne: o.numberOne === !0
			} },
			daily: s.map((e) => {
				let t = z(e);
				if (typeof t.day != "string" || !/^\d{4}-\d{2}-\d{2}$/.test(t.day)) throw Error("Invalid sales day.");
				return {
					day: t.day,
					count: De(t.count),
					low: H(t.low),
					median: H(t.median),
					high: H(t.high)
				};
			})
		};
	}
	if (!Array.isArray(r.families) || !Array.isArray(r.quests) || !Array.isArray(n.auctions)) throw Error("Invalid card details.");
	return {
		id: t,
		name: B(r.name),
		rarity: B(r.rarity),
		families: r.families.map((e) => {
			let t = z(e);
			return {
				id: B(t.id),
				name: B(t.name)
			};
		}),
		quests: r.quests.map((e) => B(z(e).id)),
		auctions: n.auctions.map((e) => {
			let t = z(e);
			return {
				finish: Le(t.finish),
				price: H(t.price),
				...typeof t.bids == "number" && Number.isSafeInteger(t.bids) && t.bids >= 0 && { bids: t.bids },
				endsAt: ke(t.endsAt)
			};
		}),
		markets: i
	};
}
function ze(e, t) {
	if (!Array.isArray(e)) throw Error("Open listings unavailable.");
	return e.map((e) => {
		let n = z(e);
		if (z(n.card).id !== t || typeof n.id != "string" || !/^[0-9a-f]{24}$/.test(n.id)) throw Error("Invalid listing.");
		return {
			id: n.id,
			finish: Le(n.finish),
			startPrice: H(n.startPrice),
			...typeof n.price == "string" && /^\d+$/.test(n.price) && { price: n.price },
			...typeof n.bids == "number" && Number.isSafeInteger(n.bids) && n.bids >= 0 && { bids: n.bids },
			endsAt: ke(n.endsAt)
		};
	});
}
// src/shared/types.ts
var Be = [
	"plain",
	"veil",
	"fullart"
], Ve = {
	plain: "Standard",
	veil: "Shiny",
	fullart: "Full art"
};
function W(e) {
	return e instanceof Error ? e.message : "The request failed. Please try again.";
}
// src/shared/sale-observations.ts
var He = (e, t) => ({
	sold: e,
	total: t,
	percent: t ? Math.round(e / t * 100) : null
});
function Ue(e, t) {
	let n = 0, r = 0;
	for (let i of t) n += e[i].sold, r += e[i].total;
	return He(n, r);
}
function G(e) {
	return e.fullArt ? "fullart" : e.veil === !0 ? "veil" : "plain";
}
// src/kosmora/my-listings.ts
var K = [
	"selling",
	"sold",
	"unsold"
], We = () => ({
	selling: 50,
	sold: 50,
	unsold: 50
});
function q(e) {
	if (typeof e == "string") try {
		return V(e).toLowerCase();
	} catch {
		return;
	}
}
var Ge = (e) => /^cancel/i.test(e ?? "");
function Ke(e) {
	if (e === "expired" || Ge(e)) return "unsold";
	if (e === "sold") return "sold";
	if (e === "open") return "selling";
}
function qe(e) {
	let { state: t, endsAt: n } = e;
	if (typeof t != "string" || typeof n != "string" || !Number.isFinite(Date.parse(n))) return;
	let r = Ke(t);
	if (r) return {
		group: r,
		state: t,
		endsAt: n
	};
}
function Je(e) {
	if (!e || typeof e != "object") return !1;
	let { copyId: t, outcome: n } = e;
	return (t !== void 0 || n !== void 0) && (t === void 0 || typeof t == "string" && q(t) === t) && (n === void 0 || !!n && typeof n == "object" && qe({
		state: n.state,
		endsAt: n.endsAt
	})?.group === n.group && K.includes(n.group));
}
function Ye(e, t) {
	let n = t.copyId ?? e.copyId, r = e.group ?? Ke(e.state), i = r === "sold" || r === "unsold" ? void 0 : t.outcome;
	return n === e.copyId && (!i || e.group === i.group && e.state === i.state && e.endsAt === i.endsAt) ? e : i ? {
		...e,
		copyId: n,
		group: i.group,
		state: i.state,
		endsAt: i.endsAt
	} : {
		...e,
		copyId: n
	};
}
function Xe(e) {
	try {
		let t = z(e);
		return V(t.id), Oe(t.subjectId), ke(t.endsAt), H(t.startPrice), B(t.state), K.includes(t.group) && (t.copyId === void 0 || q(t.copyId) === t.copyId) && [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish));
	} catch {
		return !1;
	}
}
function Ze(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return Qe(t.limits) && Array.isArray(t.listings) && t.listings.every(Xe) && [t.totals, t.counts].every((e) => e && K.every((t) => Number.isSafeInteger(e[t]) && e[t] >= 0)) && (t.startedAt === void 0 || Number.isFinite(t.startedAt) && t.startedAt >= 0) && Number.isFinite(t.fetchedAt) && t.fetchedAt >= 0;
}
function Qe(e) {
	return !e || typeof e != "object" ? !1 : K.every((t) => {
		let n = e[t];
		return Number.isInteger(n) && n >= 1 && n <= 1e6;
	});
}
var $e = (e) => K.every((t) => e.counts[t] >= e.totals[t]);
function et(e, t = K) {
	let n = { ...e.limits };
	for (let r of t) if (e.counts[r] < e.totals[r] && (n[r] = Math.min(e.totals[r], Math.max(n[r] * 2, 50)), n[r] <= e.limits[r])) throw Error("Your listing history stopped before all auctions were returned.");
	return n;
}
// src/kosmora/listing-capture.ts
function tt(e) {
	try {
		let t = z(e);
		return V(t.auctionId), typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0 && (t.startPrice === void 0 || H(t.startPrice) === t.startPrice) && (t.copyId === void 0 || q(t.copyId) === t.copyId);
	} catch {
		return !1;
	}
}
function nt(e) {
	try {
		let t = z(e);
		return V(t.id) === t.id && (t.finish === void 0 || [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish))) && Oe(t.subjectId) === t.subjectId && H(t.startPrice) === t.startPrice && (t.copyId === void 0 || q(t.copyId) === t.copyId) && typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0;
	} catch {
		return !1;
	}
}
// src/shared/sale-status.ts
var rt = (e) => e === "plain" || e === "veil" || e === "fullart", it = (e) => "kosmore.saleStatus." + e, at = 864e5;
function ot(e) {
	return !!e && typeof e.auctionId == "string" && q(e.auctionId) === e.auctionId && (e.subjectId === void 0 || U(e.subjectId)) && (e.finish === void 0 || rt(e.finish)) && (e.startPrice === void 0 || e.kind === "listed" && typeof e.startPrice == "string" && /^\d+$/.test(e.startPrice)) && (e.copyId === void 0 || q(e.copyId) === e.copyId) && (e.relistOf === void 0 || q(e.relistOf) === e.relistOf) && (e.kind === "listed" || e.kind === "canceled") && Number.isSafeInteger(e.at) && e.at > 0 && e.at <= Date.now();
}
function st(e, t, n, r = Date.now()) {
	let i = { ...e };
	for (let { auctionId: e, subjectId: n, copyId: r, relistOf: a, kind: o, at: s, finish: c, startPrice: l } of t) {
		let t = i[e];
		i[e] = {
			...t,
			subjectId: t?.subjectId ?? n,
			...c && { finish: c },
			...l !== void 0 && o === "listed" && { startPrice: l },
			...r && { copyId: r },
			...a && { relistOf: a },
			[o]: Math.min(t?.[o] ?? s, s)
		};
	}
	let a = new Map(Object.entries(i));
	for (let e of n) {
		let t = e.id.toLowerCase();
		a.set(t, {
			...a.get(t),
			...e
		});
	}
	let o = /* @__PURE__ */ new Map(), s = /* @__PURE__ */ new Map();
	for (let e of a.values()) e.copyId && e.finish && s.set(e.copyId, e.finish);
	for (let { copyId: e, subjectId: t } of a.values()) e && t && o.set(e, t);
	for (let [e, t] of Object.entries(i)) {
		let n = a.get(e), r = t.relistOf ? a.get(t.relistOf) : void 0, c = t.copyId ?? n?.copyId ?? r?.copyId, l = t.subjectId ?? n?.subjectId ?? r?.subjectId ?? (c && o.get(c)), u = t.finish ?? n?.finish ?? r?.finish ?? (c ? s.get(c) : void 0), d = t.startPrice ?? n?.startPrice;
		(l !== t.subjectId || c !== t.copyId || u !== t.finish || d !== t.startPrice) && (i[e] = {
			...t,
			subjectId: l,
			copyId: c,
			...u && { finish: u },
			...d !== void 0 && { startPrice: d }
		}, a.set(e, i[e]), l && c && o.set(c, l));
	}
	for (let [e, t] of Object.entries(i)) Math.max(t.listed ?? 0, t.canceled ?? 0) <= r - at && delete i[e];
	return i;
}
function ct(e) {
	let t = new Set(e.auctionIds);
	return {
		at: e.at,
		until: e.at + at,
		count: t.size,
		auctionIds: t,
		finishes: e.finishes
	};
}
function lt(e, t, n, r = Date.now(), i, a) {
	let o = Math.max(n?.at ?? 0, r - at), s = n?.count ?? 0, c = !1;
	for (let [l, u] of Object.entries(e)) {
		if (u.subjectId !== t || a && (u.finish ?? i?.finishes?.[l]) !== a) continue;
		let e = (u.listed ?? 0) > o, d = (u.canceled ?? 0) > o;
		if (u.listed !== void 0 && u.canceled === void 0 && n?.count === 0 && !n.auctionIds && u.listed >= n.at - 3e5 && u.listed > r - at && (!i || u.listed >= i.at || i.auctionIds?.has(l))) return !0;
		if (e || d) {
			if (c = !0, e && u.canceled === void 0) return !0;
			d && (n?.auctionIds ? n.auctionIds.has(l) : !e) && s--;
		}
	}
	return c ? s > 0 : void 0;
}
// src/shared/messages.ts
var ut = (e) => typeof e == "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(e);
function dt(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return ut(t.requestId) && (t.op === "listingCopiesObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && /^[1-9]\d{0,17}$/.test(t.subjectId) && t.copies && Number.isSafeInteger(t.copies.at) && t.copies.at > 0 && t.copies.at <= Date.now() && (t.copies.finishes === void 0 || t.copies.finishes !== null && typeof t.copies.finishes == "object" && Object.entries(t.copies.finishes).every(([e, t]) => q(e) === e && rt(t))) && Array.isArray(t.copies.auctionIds) && t.copies.auctionIds.every((e) => typeof e == "string" && q(e) === e) || t.op === "listingObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && t.subjectId === "0" && Array.isArray(t.rows) && (t.saveHistory === void 0 || typeof t.saveHistory == "boolean") && t.rows.length <= 500 && t.rows.every(Xe) || [
		"listingCache",
		"listingSavedPrice",
		"listingAccountVerified",
		"listingInvalidate",
		"listingHistory",
		"listingRecord",
		"listingMetadata"
	].includes(t.op) && "accountKey" in t && "subjectId" in t && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && typeof t.subjectId == "string" && /^\d+$/.test(t.subjectId) && (t.op !== "listingRecord" || Array.isArray(t.records) && t.records.length <= 500 && t.records.every(nt) && (t.changes === void 0 || Array.isArray(t.changes) && t.changes.length <= 500 && t.changes.every(ot)) && (t.receipts === void 0 || Array.isArray(t.receipts) && t.receipts.length <= 500 && t.receipts.every(tt))) && (t.op !== "listingMetadata" || Array.isArray(t.metadata) && t.metadata.length <= 100 && t.metadata.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] == "string" && q(e[0]) === e[0] && Je(e[1]))) && (t.op !== "listingHistory" || ["more", "refresh"].includes(t.mode) && (t.limits === void 0 || Qe(t.limits))) || t.op === "listingCancel" && ut(t.target) || t.op === "openOptions" && (t.section === void 0 || t.section === "stat-boxes") || [
		"sessions",
		"popupState",
		"popupActive",
		"friendPopupState",
		"browserZoom",
		"checkRelease"
	].includes(t.op) || (t.op === "popupLayout" && N(t.change) || t.op === "setTooltipScale" && Number.isInteger(t.percent) && t.percent >= 20 && t.percent <= 200) && (t.view === void 0 || typeof t.view?.account == "string" && /^[a-z0-9_]{1,24}$/.test(t.view.account) && typeof t.view.id == "string" && /^[\w-]{1,80}$/.test(t.view.id)) || t.op === "friendPopupLayout" && N(t.change, {
		minWidth: 240,
		minHeight: 160
	}) || (t.op === "albums" || t.op === "families") && Number.isInteger(t.tabId) && t.tabId >= 0 && /^[a-z0-9_]{1,24}$/.test(t.accountKey));
}
// src/shared/highlight-colors.ts
var ft = "#42EFDC", pt = {
	Red: "#FF0000",
	Orange: "#FFA500",
	Yellow: "#FFFF00",
	Green: "#008000",
	Blue: "#0000FF",
	Purple: "#800080",
	Pink: "#FFC0CB",
	White: "#FFFFFF",
	Black: "#000000"
};
function mt(e) {
	return typeof e == "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(e);
}
// src/shared/expression-values.ts
var J = 1000000n;
function ht(e, t) {
	if (!t) throw Error("Division by zero.");
	let n = e < 0n == t < 0n, r = (e) => e < 0n ? -e : e, i = (r(e) + r(t) / 2n) / r(t);
	return n ? i : -i;
}
new Map(Object.keys(p).map((e) => ["Card.Is" + e, e]));
var gt = {
	"FailureMessage.Clear": ["FailureMessage"],
	"SuccessMessage.Clear": ["SuccessMessage"],
	"CurrentPrice.Clear": ["CurrentPrice"],
	"HighlightColor.Clear": ["HighlightColor"],
	ClearAll: [
		"CurrentPrice",
		"FailureMessage",
		"SuccessMessage",
		"HighlightColor"
	]
};
function Y(e, t, n = !1) {
	return {
		args: ["decimal"],
		result: "decimal",
		description: e,
		variadic: n,
		run: (e) => t(e)
	};
}
var _t = (e) => e.reduce((e, t) => e + t, 0n), vt = {
	...Object.fromEntries(Object.entries(pt).map(([e, t]) => [e, {
		args: [],
		result: "text",
		description: "Return " + t + ".",
		run: () => t
	}])),
	Percentage: {
		args: ["decimal", "decimal"],
		result: "decimal",
		description: "Percentage(partialValue, totalValue) returns the partial value as a percent of the total.",
		run: ([e, t]) => ht(e * 100n * J, t)
	},
	Sum: Y("Add the supplied numbers.", _t, !0),
	Avg: Y("Arithmetic mean of the supplied numbers.", (e) => ht(_t(e), BigInt(e.length)), !0),
	Min: Y("Smallest supplied number.", (e) => e.reduce((e, t) => e < t ? e : t), !0),
	Max: Y("Largest supplied number.", (e) => e.reduce((e, t) => e > t ? e : t), !0),
	Round: Y("Round to the nearest whole number, ties away from zero.", ([e]) => ht(e, J) * J),
	Floor: Y("Round down to a whole number.", ([e]) => (e / J - (e % 1000000n < 0n ? 1n : 0n)) * J),
	Ceil: Y("Round up to a whole number.", ([e]) => (e / J + (e % 1000000n > 0n ? 1n : 0n)) * J),
	Abs: Y("Absolute value.", ([e]) => e < 0n ? -e : e),
	Contains: {
		args: ["list", "text"],
		result: "boolean",
		description: "Check for an exact text value in a list.",
		run: ([e, t]) => e.includes(t)
	},
	Count: {
		args: ["list"],
		result: "decimal",
		description: "Number of items in a list.",
		run: ([e]) => BigInt(e.length) * J
	},
	IsNull: {
		args: ["any"],
		nulls: "accept",
		result: "boolean",
		description: "Check whether a value is unavailable.",
		run: ([e]) => e === null
	},
	Coalesce: {
		args: ["any"],
		nulls: "first available",
		variadic: !0,
		result: "same",
		description: "First available value, evaluated left to right.",
		run: (e) => e.find((e) => e !== null) ?? null
	}
};
// src/shared/expressions.ts
function yt(e) {
	return !e.trim() || e.startsWith("//");
}
function bt(e) {
	return [...e.matchAll(/\s+|\/\/[^\r\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(?<unfinished>"(?:\\.|[^"\\\n])*\\?|'(?:\\.|[^'\\\n])*\\?)|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|&&|\|\||==|!=|>=|<=|./gs)].map((e) => ({
		text: e[0],
		at: e.index,
		unfinished: !!e.groups?.unfinished
	}));
}
// src/shared/pricing-functions.ts
function xt(e) {
	if (!Array.isArray(e)) throw Error("Expected a list of pricing functions.");
	let t = /* @__PURE__ */ new Set();
	return e.map((e) => {
		if (!e || typeof e.name != "string" || !/^[A-Za-z_]\w*$/.test(e.name) || e.name in vt || e.name in gt || /^(if|else|return|true|false|null|Card|CurrentPrice)$/.test(e.name)) throw Error("Use a callable function name distinct from built-in names and keywords.");
		if (t.has(e.name)) throw Error("Duplicate function name: " + e.name);
		if (t.add(e.name), ![
			"boolean",
			"decimal",
			"text"
		].includes(e.returns) || typeof e.description != "string" || typeof e.source != "string") throw Error("Invalid function definition for " + e.name + ".");
		return {
			name: e.name,
			description: e.description,
			returns: e.returns,
			source: e.source
		};
	});
}
function St(e) {
	let t = /* @__PURE__ */ new Map();
	if (!Array.isArray(e)) return {
		definitions: xt(e),
		names: t
	};
	let n = new Set(e.map((e) => e?.name));
	for (let e of [
		"Percentage",
		"ClearAll",
		...Object.keys(pt)
	]) {
		if (!n.has(e)) continue;
		let r = 2;
		for (; n.has(e + "_" + r);) r++;
		t.set(e, e + "_" + r);
	}
	return {
		definitions: xt(t.size ? e.map((e) => typeof e?.source == "string" ? {
			...e,
			name: t.get(e.name) ?? e.name,
			source: Ct(e.source, t, !0)
		} : e) : e),
		names: t
	};
}
function Ct(e, t, n = !1) {
	if (!t.size) return e;
	let r = bt(e), i = "", a = "";
	for (let e = r.length - 1; e >= 0; e--) {
		let o = r[e];
		if (yt(o.text)) continue;
		let s = o.text;
		i !== "(" || n && a !== ")" || (o.text = t.get(s) ?? s), a = i, i = s;
	}
	return r.map((e) => e.text).join("");
}
function wt(e, t, n = !1) {
	return t.size ? {
		...e,
		rules: e.rules.map((e) => e.expression ? {
			...e,
			expression: {
				...e.expression,
				source: Ct(e.expression.source, t, n)
			}
		} : e)
	} : e;
}
// src/shared/pricing-policies.ts
var Tt = {
	FullArt: 1e5,
	Shiny: 5e3,
	NumberOne: 5e3
};
function Et(e, t = e.find((e) => e.enabled !== !1 && e.isDefault)?.id) {
	return e.some((e) => e.enabled !== !1 && e.id === t) || (t = e.find((e) => e.enabled !== !1)?.id), e.map((e) => ({
		...e,
		isDefault: e.id === t
	}));
}
var Dt = "first-use", Ot = "kosmore-example-policy", kt = "Example Policy";
function At(e, t, n = Dt) {
	if (n === "first-use" && (t || e.length > 0) || e.some((e) => e.id === Ot || e.name.toLowerCase() === kt.toLowerCase())) return e;
	let r = {
		id: Ot,
		name: kt,
		description: "Undercut the lowest active listing by 1 Kosmo. If no listing price is available, use recent sale prices.",
		isDefault: !1,
		rules: [{
			id: "undercut-active-listing",
			name: "Undercut Active Listing",
			description: "When there are active listings, subtract 1 Kosmo from the lowest price, round down, and stop.",
			enabled: !0,
			stopProcessing: !0,
			expression: {
				version: 1,
				source: "if (Card.ActiveListingCount > 0) {\n    return Floor(Card.LowestListed - 1);\n}"
			}
		}, {
			id: "undercut-last-sale-median",
			name: "Undercut Last Sale/Median",
			description: "Use the higher of the last sale and median, subtract 1 Kosmo, and round down. If only one price is available, use that price.",
			enabled: !0,
			stopProcessing: !0,
			expression: {
				version: 1,
				source: "return Floor(Coalesce(Max(Card.LastSale, Card.Median), Card.LastSale, Card.Median) - 1);"
			}
		}]
	};
	return Et([...e, r]);
}
function jt() {
	return {
		id: "kosmore-highlight-example",
		name: "Example Policy",
		isDefault: !0,
		description: "Highlight shiny cards using the policy’s default color.",
		defaultColor: ft,
		rules: [{
			id: "highlight-shiny",
			name: "Shiny cards",
			enabled: !0,
			stopProcessing: !0,
			expression: {
				version: 1,
				source: "return Card.IsShiny;"
			}
		}]
	};
}
function Mt(e) {
	if (!Array.isArray(e)) return [];
	let t = /* @__PURE__ */ new Set();
	return e.filter((e) => !e || typeof e.id != "string" || !e.id.trim() || t.has(e.id) || typeof e.name != "string" || !e.name.trim() ? !1 : (t.add(e.id), !0));
}
function Nt(e, t = !1) {
	return Et(Mt(e).map((e) => ({
		id: e.id,
		name: e.name.trim(),
		...typeof e.description == "string" && e.description.trim() && { description: e.description.trim() },
		isDefault: e.isDefault === !0,
		...e.enabled === !1 && { enabled: !1 },
		...t && { defaultColor: mt(e.defaultColor) ? e.defaultColor : "#42EFDC" },
		...!t && e.minimums && typeof e.minimums == "object" ? { minimums: Object.fromEntries(Object.entries(e.minimums).filter(([e, t]) => (Object.hasOwn(p, e) || Object.hasOwn(Tt, e)) && _(t, Object.hasOwn(p, e) ? p[e] : 0))) } : {},
		rules: Mt(e.rules).map((e) => ({
			id: e.id,
			name: e.name.trim(),
			...typeof e.description == "string" && e.description.trim() && { description: e.description.trim() },
			enabled: e.enabled !== !1,
			...e.stopProcessing === !0 && { stopProcessing: !0 },
			...e.expression && typeof e.expression == "object" && "version" in e.expression && e.expression.version === 1 && "source" in e.expression && typeof e.expression.source == "string" ? { expression: {
				version: 1,
				source: e.expression.source
			} } : {}
		}))
	})));
}
// src/shared/stat-catalog.ts
var Pt = [
	{
		id: "minPrice",
		label: "Min Price",
		description: "Lowest completed-sale price for the selected variants.",
		source: "prices",
		preview: { value: "12" },
		read: (e) => ({
			value: e.prices.min ?? "—",
			title: e.priceNotice
		})
	},
	{
		id: "medianPrice",
		label: "Median Price",
		description: "Median completed-sale price for the selected variants.",
		source: "prices",
		preview: { value: "18" },
		read: (e) => ({
			value: e.prices.median ?? "—",
			title: e.priceNotice
		})
	},
	{
		id: "maxPrice",
		label: "Max Price",
		description: "Highest completed-sale price for the selected variants.",
		source: "prices",
		preview: { value: "24" },
		read: (e) => ({
			value: e.prices.max ?? "—",
			title: e.priceNotice
		})
	},
	{
		id: "salesCount",
		label: "Sales · 30 days",
		description: "Completed-sale count across the selected variants.",
		source: "sales",
		preview: { value: "9" },
		read: (e) => ({
			value: e.saleCount === null ? "—" : `${e.saleCount.toLocaleString()}${e.complete ? "" : "+"}`,
			title: e.complete ? "Completed sales across the selected market finish groups." : "Incomplete while one or more finish groups are unavailable."
		})
	},
	{
		id: "activeAuctions",
		label: "Active Auctions",
		description: "Open, unexpired market listings matching this card and finish.",
		source: "auctions",
		preview: { value: "7" },
		read: (e) => ({
			value: typeof e.activeAuctions == "number" ? e.activeAuctions.toLocaleString() : "—",
			title: e.activeAuctions instanceof Error ? e.activeAuctions.message : typeof e.activeAuctions == "number" ? "Active listings matching this card and finish. Counts are cached for up to 30 seconds; Refresh checks again." : e.cardError ?? "Loading active auctions…"
		})
	},
	{
		id: "saleRate",
		label: "Sale Rate · 30 days",
		description: "Estimated share sold for the selected finishes. Uses 30 days of locally cached sales and auction history, including stale data. The estimate divides sales by sales plus known unsold and still-open listings. Enabling it makes no additional requests.",
		source: "observed",
		preview: { value: "67% · 3" },
		read: (e) => Ft(e)
	}
];
function Ft(e) {
	if (!e.saleRates) return {
		value: "—",
		title: "Loading card details…"
	};
	let t = Ue(e.saleRates, e.finishes), n = `${Be.filter((t) => e.finishes.includes(t)).map((t) => {
		let n = e.saleRates[t];
		return `${Ve[t]}: ${n.total ? `${n.sold} of ${n.total} sold` : "none observed"}`;
	}).join(" · ")}. Estimated from locally cached sales, unsold outcomes and open auctions over 30 days. Cached snapshots may be stale.`;
	return t.percent === null ? {
		value: "—",
		title: n
	} : {
		value: `${t.percent}% · ${t.total}`,
		title: n
	};
}
var It = () => Pt.map(({ id: e }) => ({
	id: e,
	enabled: !0
}));
function Lt(e) {
	if (!Array.isArray(e)) return It();
	let t = new Map(Pt.map((e) => [e.id, e])), n = /* @__PURE__ */ new Set(), r = [];
	for (let i of e) {
		if (!i || typeof i != "object") continue;
		let { id: e, enabled: a } = i;
		e && t.has(e) && !n.has(e) && (n.add(e), r.push({
			id: e,
			enabled: typeof a != "boolean" || a
		}));
	}
	return [...r, ...It().filter((e) => !n.has(e.id))];
}
function Rt(e, t = "per friend") {
	let n = [];
	for (let r of e) {
		let e = r.trim().replace(/\s+/g, " ");
		if (e) {
			if (e.length > 256) throw Error("Family names can have up to 256 characters.");
			if (n.some((t) => t.toLowerCase() === e.toLowerCase()) || n.push(e), n.length > 50) throw Error(`You can save up to 50 families ${t}.`);
		}
	}
	return n;
}
// src/shared/settings.ts
var X = "kosmore.settings", zt = () => ({
	schemaVersion: 1,
	enabled: !0,
	disableHoverTooltipInPulsar: !1,
	disableHoverTooltipInVortex: !1,
	disableHoverTooltipOnFullArts: !1,
	disableHoverTooltipOnUserProfiles: !1,
	disableHoverTooltipInTomes: !1,
	useOverlayButtonInsteadOfHover: !1,
	tooltipTakesFocus: !1,
	outsideClickClosesTooltipOnly: !1,
	fullScreenCenteredOnOpen: !1,
	tooltipUiScale: 100,
	lockTooltipToBrowserZoom: !1,
	enablePopOuts: !0,
	popOutMode: "window",
	socialEnabled: !0,
	socialRemindersMasterEnabled: !0,
	profileRemindersEnabled: !0,
	profileRemindersPinned: !1,
	socialRemindersEnabled: !0,
	socialRemindersPinned: !1,
	tradeRemindersEnabled: !0,
	showTradeFamilyBadges: !0,
	showTradePossibleInterest: !0,
	tradeRaritySymbols: !0,
	showTradeNotes: !0,
	tradeNotesPinned: !1,
	tradeNotesHoverDelayMs: 300,
	tradeNotesDismissDelayMs: 200,
	tradeNotesWidth: 320,
	tradeNotesHeight: 240,
	friendTooltipEnabled: !0,
	friendHoverDelayMs: 300,
	friendDismissDelayMs: 200,
	friendTooltipWidth: 320,
	lockFriendTooltipToBrowserZoom: !1,
	friendTooltipHeight: 560,
	friendTooltipPosition: null,
	hotkeysEnabled: !0,
	navigationHotkeysEnabled: !0,
	hoverTooltipHotkeysEnabled: !0,
	packOpeningsEnabled: !0,
	packOpeningHotkeysEnabled: !1,
	anyKeyDismissesFoundPack: !0,
	autoSkipOpening: !1,
	autoDismissFoundPack: !1,
	showRemainingPackCount: !0,
	showCustomHighlights: !1,
	packShowHighlights: !1,
	collectionShowHighlights: !1,
	albumsShowHighlights: !1,
	fusionPreviewShowHighlights: !1,
	fusionResultsShowHighlights: !1,
	packHighlightPolicy: "",
	collectionHighlightPolicy: "",
	albumsHighlightPolicy: "",
	fusionPreviewHighlightPolicy: "",
	fusionResultsHighlightPolicy: "",
	highlightPolicies: [],
	hasHadHighlightPolicy: !1,
	packShowPriceWarning: !1,
	showPriceWarning: !0,
	collectionShowPriceWarning: !1,
	collectionWarningThreshold: 200,
	collectionWarningOmitMythic: !1,
	albumsShowPriceWarning: !1,
	albumsWarningThreshold: 200,
	albumsWarningOmitMythic: !1,
	packWarningThreshold: 200,
	packWarningOmitMythic: !1,
	cardOverlaysEnabled: !0,
	disableCardOverlaysInPulsar: !1,
	disableCardOverlaysInVortex: !1,
	disableCardOverlaysOnFullArts: !1,
	disableCardOverlaysOnUserProfiles: !1,
	disableCardOverlaysInTomes: !1,
	salesOverlaysEnabled: !0,
	showSalesLastSale: !0,
	salesLastSaleSetsPrice: !0,
	salesLastSaleAdjustment: 0,
	showSalesMedian: !1,
	salesMedianSetsPrice: !0,
	salesMedianAdjustment: 0,
	showSalesLowestListing: !0,
	salesLowestListingSetsPrice: !0,
	salesLowestListingAdjustment: 0,
	showSalesMyLastListing: !0,
	salesMyLastListingSetsPrice: !0,
	salesMyLastListingAdjustment: 0,
	salesDiscountEnabled: !1,
	salesDiscountAmount: 25,
	salesDiscountMode: "flat",
	salesDiscountThreshold: 5,
	salesCustomPricingEnabled: !0,
	salesPricingPolicies: [],
	salesPricingFunctions: [],
	hasHadPricingPolicy: !1,
	salesCustomMinimumsEnabled: !1,
	salesCustomMinimums: { ...p },
	salesQuickPricesEnabled: !1,
	salesQuickPrices: [],
	statBoxesEnabled: !0,
	pinnedAlbumsEnabled: !0,
	closeTooltipWhenAddedToAlbum: !1,
	applyCloseBehaviorToPinnedTooltips: !1,
	hoverDelayMs: 300,
	dismissDelayMs: 200,
	popupWidth: 440,
	popupHeight: 900,
	popupPosition: null,
	showSaleHistoryOverlay: !0,
	showLastSalePriceOverlay: !0,
	useMedianOverlayPrice: !1,
	showActiveAuctionsOverlay: !0,
	showLowestListingPriceOverlay: !0,
	showAuctionBidCounts: !0,
	showOnSaleOverlay: !0,
	highlightLowestListings: !1,
	warnUndercutListings: !1,
	showFriendInterestOverlay: !0,
	showQuestOverlay: !0,
	collectionViewsEnabled: !0,
	collectionViewsRestore: !1,
	collectionViewsControls: !0,
	collectionViewsCreate: !0,
	collectionViewsUpdate: !0,
	collectionViewsEdit: !0,
	collectionViewsHotkeys: !0,
	collectionViewsAnywhere: !0,
	collectionViewsPinned: !0,
	collectionViews: {},
	fusionSettingsEnabled: !0,
	fusionShowPriceWarning: !0,
	fusionWarningThreshold: 200,
	fusionReviewOverlayButton: !0,
	fusionReviewOverlayButtonDisableWhenPoppedOut: !0,
	fusionReviewOutsideClickOnly: !0,
	fusionReviewOutsideClickOnlyDisableWhenPoppedOut: !0,
	familyImpactOverlaysEnabled: !0,
	useFamilyBlacklist: !1,
	familyBlacklist: [],
	showSalesFamilyOverlay: !0,
	showFusionFamilyOverlay: !0,
	showTradeFamilyOverlay: !0,
	showVortexFamilyOverlay: !0,
	stats: It(),
	hotkeys: {},
	packOpeningHotkeys: {},
	hoverTooltipHotkeys: {},
	pinnedAlbums: {},
	pinnedAlbumHotkeys: {}
});
function Bt(e) {
	let t = zt();
	if (!e || typeof e != "object") return t;
	let n = e;
	if (n.schemaVersion !== 1) return t;
	n.popOutMode === "pictureInPicture" && (t.popOutMode = n.popOutMode), t.collectionViews = xe(n.collectionViews), t.salesPricingPolicies = Nt(n.salesPricingPolicies), t.highlightPolicies = Nt(n.highlightPolicies, !0), t.hasHadHighlightPolicy = n.hasHadHighlightPolicy === !0 || t.highlightPolicies.length > 0;
	for (let e of [
		"packHighlightPolicy",
		"collectionHighlightPolicy",
		"albumsHighlightPolicy",
		"fusionPreviewHighlightPolicy",
		"fusionResultsHighlightPolicy"
	]) typeof n[e] == "string" && t.highlightPolicies.some((t) => t.id === n[e] && t.enabled !== !1) && (t[e] = n[e]);
	if (n.salesPricingFunctions !== void 0) try {
		let { definitions: e, names: r } = St(n.salesPricingFunctions);
		t.salesPricingFunctions = e, r.size && (t.highlightPolicies = t.highlightPolicies.map((e) => wt(e, r, !0))), r.size && (t.salesPricingPolicies = t.salesPricingPolicies.map((e) => wt(e, r, !0)));
	} catch {}
	if (t.hasHadPricingPolicy = n.hasHadPricingPolicy === !0 || t.salesPricingPolicies.length > 0, t.stats = Lt(n.stats), t.hotkeys = ue(n.hotkeys), t.packOpeningHotkeys = de(n.packOpeningHotkeys, t.hotkeys), t.hoverTooltipHotkeys = fe(n.hoverTooltipHotkeys, t.hotkeys, t.packOpeningHotkeys), t.popupPosition = j(n.popupPosition), t.friendTooltipPosition = j(n.friendTooltipPosition), Array.isArray(n.familyBlacklist) && n.familyBlacklist.every((e) => typeof e == "string")) try {
		t.familyBlacklist = Rt(n.familyBlacklist, "in the family blacklist");
	} catch {}
	typeof n.enabled == "boolean" && (t.enabled = n.enabled);
	for (let e of /* @__PURE__ */ "disableHoverTooltipInPulsar.disableCardOverlaysInPulsar.disableHoverTooltipInVortex.disableHoverTooltipOnFullArts.disableHoverTooltipOnUserProfiles.disableHoverTooltipInTomes.disableCardOverlaysInVortex.disableCardOverlaysOnFullArts.disableCardOverlaysOnUserProfiles.disableCardOverlaysInTomes.useOverlayButtonInsteadOfHover.tooltipTakesFocus.outsideClickClosesTooltipOnly.fullScreenCenteredOnOpen.lockTooltipToBrowserZoom.enablePopOuts.lockFriendTooltipToBrowserZoom.socialEnabled.socialRemindersMasterEnabled.profileRemindersEnabled.profileRemindersPinned.socialRemindersEnabled.socialRemindersPinned.tradeRemindersEnabled.showTradeFamilyBadges.showTradePossibleInterest.tradeRaritySymbols.showTradeNotes.tradeNotesPinned.showTradeFamilyOverlay.showVortexFamilyOverlay.collectionViewsEnabled.collectionViewsRestore.collectionViewsControls.collectionViewsCreate.collectionViewsUpdate.collectionViewsEdit.collectionViewsHotkeys.collectionViewsAnywhere.collectionViewsPinned.fusionSettingsEnabled.fusionShowPriceWarning.fusionReviewOverlayButton.fusionReviewOverlayButtonDisableWhenPoppedOut.fusionReviewOutsideClickOnly.fusionReviewOutsideClickOnlyDisableWhenPoppedOut.familyImpactOverlaysEnabled.useFamilyBlacklist.showSalesFamilyOverlay.friendTooltipEnabled.hotkeysEnabled.navigationHotkeysEnabled.hoverTooltipHotkeysEnabled.packOpeningsEnabled.packOpeningHotkeysEnabled.anyKeyDismissesFoundPack.autoSkipOpening.autoDismissFoundPack.showRemainingPackCount.packShowPriceWarning.packWarningOmitMythic.showCustomHighlights.packShowHighlights.collectionShowHighlights.albumsShowHighlights.fusionPreviewShowHighlights.fusionResultsShowHighlights.showPriceWarning.collectionShowPriceWarning.collectionWarningOmitMythic.albumsShowPriceWarning.albumsWarningOmitMythic.cardOverlaysEnabled.showAuctionBidCounts.highlightLowestListings.warnUndercutListings.salesOverlaysEnabled.showSalesLastSale.salesLastSaleSetsPrice.showSalesMedian.salesMedianSetsPrice.useMedianOverlayPrice.showSalesLowestListing.salesLowestListingSetsPrice.showSalesMyLastListing.salesMyLastListingSetsPrice.salesDiscountEnabled.salesCustomPricingEnabled.salesCustomMinimumsEnabled.salesQuickPricesEnabled.statBoxesEnabled.pinnedAlbumsEnabled".split(".")) typeof n[e] == "boolean" && (t[e] = n[e]);
	for (let e of [
		"salesLastSaleAdjustment",
		"salesMedianAdjustment",
		"salesLowestListingAdjustment",
		"salesMyLastListingAdjustment"
	]) x(n[e]) && (t[e] = n[e]);
	for (let e of [
		"fusionWarningThreshold",
		"packWarningThreshold",
		"collectionWarningThreshold",
		"albumsWarningThreshold"
	]) v(n[e]) && (t[e] = n[e]);
	_(n.salesDiscountAmount, 1) && (t.salesDiscountAmount = n.salesDiscountAmount), n.salesDiscountMode === "percent" && (t.salesDiscountMode = "percent"), y(n.salesDiscountThreshold) && (t.salesDiscountThreshold = n.salesDiscountThreshold), Array.isArray(n.salesQuickPrices) && (t.salesQuickPrices = n.salesQuickPrices.filter((e) => _(e)));
	for (let e of Object.keys(p)) {
		let r = n.salesCustomMinimums?.[e];
		_(r, p[e]) && (t.salesCustomMinimums[e] = r);
	}
	typeof n.closeTooltipWhenAddedToAlbum == "boolean" && (t.closeTooltipWhenAddedToAlbum = n.closeTooltipWhenAddedToAlbum), typeof n.applyCloseBehaviorToPinnedTooltips == "boolean" && (t.applyCloseBehaviorToPinnedTooltips = n.applyCloseBehaviorToPinnedTooltips), typeof n.showSaleHistoryOverlay == "boolean" && (t.showSaleHistoryOverlay = n.showSaleHistoryOverlay), typeof n.showLastSalePriceOverlay == "boolean" && (t.showLastSalePriceOverlay = n.showLastSalePriceOverlay), typeof n.showActiveAuctionsOverlay == "boolean" && (t.showActiveAuctionsOverlay = n.showActiveAuctionsOverlay), typeof n.showLowestListingPriceOverlay == "boolean" && (t.showLowestListingPriceOverlay = n.showLowestListingPriceOverlay), typeof n.showOnSaleOverlay == "boolean" && (t.showOnSaleOverlay = n.showOnSaleOverlay), typeof n.showFriendInterestOverlay == "boolean" && (t.showFriendInterestOverlay = n.showFriendInterestOverlay), typeof n.showQuestOverlay == "boolean" && (t.showQuestOverlay = n.showQuestOverlay), typeof n.showFusionFamilyOverlay == "boolean" && (t.showFusionFamilyOverlay = n.showFusionFamilyOverlay), typeof n.hoverDelayMs == "number" && Number.isFinite(n.hoverDelayMs) && (t.hoverDelayMs = Math.min(2e3, Math.max(100, Math.round(n.hoverDelayMs))));
	for (let [e, r, i] of [
		[
			"tradeNotesHoverDelayMs",
			100,
			2e3
		],
		[
			"tradeNotesDismissDelayMs",
			0,
			3e4
		],
		[
			"tradeNotesWidth",
			240,
			1200
		],
		[
			"tradeNotesHeight",
			120,
			1600
		],
		[
			"friendHoverDelayMs",
			100,
			2e3
		],
		[
			"friendDismissDelayMs",
			0,
			3e4
		],
		[
			"friendTooltipWidth",
			240,
			1200
		],
		[
			"friendTooltipHeight",
			160,
			1600
		],
		[
			"dismissDelayMs",
			0,
			3e4
		],
		[
			"popupWidth",
			E.minWidth,
			1200
		],
		[
			"tooltipUiScale",
			20,
			200
		],
		[
			"popupHeight",
			E.minHeight,
			1600
		]
	]) {
		let a = n[e];
		typeof a == "number" && Number.isFinite(a) && (t[e] = Math.min(i, Math.max(r, Math.round(a))));
	}
	if (n.pinnedAlbums && typeof n.pinnedAlbums == "object") for (let [e, r] of Object.entries(n.pinnedAlbums)) /^[a-z0-9_]{1,24}$/.test(e) && Array.isArray(r) && Object.defineProperty(t.pinnedAlbums, e, {
		enumerable: !0,
		configurable: !0,
		writable: !0,
		value: [...new Set(r.filter((e) => typeof e == "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(e)))].slice(0, 200)
	});
	return t.pinnedAlbumHotkeys = le(n.pinnedAlbumHotkeys, t.pinnedAlbums, t.hotkeys, t.packOpeningHotkeys, t.hoverTooltipHotkeys), t;
}
function Vt(e) {
	let t = Bt(e);
	return t.hasHadHighlightPolicy || (t.highlightPolicies = [jt()]), t.hasHadHighlightPolicy = !0, t.salesPricingPolicies = At(t.salesPricingPolicies, t.hasHadPricingPolicy), t.hasHadPricingPolicy ||= t.salesPricingPolicies.length > 0, t;
}
async function Ht() {
	return Vt((await chrome.storage.local.get(X))[X]);
}
function Ut(e) {
	return navigator.locks.request(X, e);
}
async function Wt(e) {
	let t = Vt(e);
	return await chrome.storage.local.set({ [X]: t }), t;
}
// src/shared/listing-cache.ts
var Gt = "kosmore.myListingPrices", Kt = "kosmore.listingHistory.", qt = (e) => e > 0 && Date.now() - e < 3e5, Jt = (e, t) => K.every((n) => e.counts[n] >= e.totals[n] || e.limits[n] >= t[n]), Yt = () => new DOMException("Listing lookup canceled.", "AbortError");
function Xt(e, t) {
	let n = new Map(t.map((e) => [e.id, e])), r = new Map(e.map((e) => [e.id, e])), i = /* @__PURE__ */ new Map(), a = [];
	for (let t of e) n.has(t.id) ? (i.set(t.id, a), a = []) : a.push(t);
	if (!i.size) return [...e, ...t];
	let o = [];
	for (let e of t) {
		for (let t of i.get(e.id) ?? []) o.push(t);
		let t = r.get(e.id), n = t && (t.group === "sold" || t.group === "unsold");
		o.push({
			...t,
			...e,
			...n && e.group === "selling" && {
				group: t.group,
				state: t.state,
				endsAt: t.endsAt
			},
			startPrice: t?.startPrice ?? e.startPrice,
			copyId: e.copyId ?? t?.copyId
		});
	}
	return o.concat(a);
}
var Zt = class {
	local;
	session;
	writes = Promise.resolve();
	pending = /* @__PURE__ */ new Map();
	epochs = /* @__PURE__ */ new Map();
	legacyIndex;
	constructor(e, t) {
		this.local = e, this.session = t;
	}
	write(e) {
		let t = this.writes.then(e);
		return this.writes = t.catch(() => {}), t;
	}
	key(e, t) {
		return `kosmore.listingRecord.${e}.${t}`;
	}
	updateSaleStatus(e, t, n = [], r) {
		return this.write(async () => {
			let i = it(e), a = (await this.local.get(i))[i];
			if (!a && !t.length && !r?.auctionIds.length) return;
			let o = new Set(t.filter((e) => !e.subjectId || !e.finish).map((e) => e.auctionId)), s = [...n];
			if (o.size) for (let [e, t] of Object.entries(a?.copies ?? {})) for (let n of t.auctionIds) o.has(n) && s.push({
				id: n,
				subjectId: e,
				finish: t.finishes?.[n]
			});
			let c = st(a?.changes ?? {}, t, s), l = new Set(Object.values(c).map((e) => e.subjectId)), u = { ...a?.copies };
			for (let [e, t] of Object.entries(u)) !l.has(e) && (!t.auctionIds.length || t.at < Date.now() - 864e5) && delete u[e];
			r && (l.has(r.subjectId) || r.auctionIds.length || a?.copies[r.subjectId]) && r.at >= (u[r.subjectId]?.at ?? 0) && (u[r.subjectId] = {
				at: r.at,
				auctionIds: r.auctionIds,
				finishes: r.finishes
			});
			let d = {
				changes: c,
				copies: u
			};
			return JSON.stringify(a) !== JSON.stringify(d) && await this.local.set({ [i]: d }), c;
		});
	}
	decode(e, t, n) {
		let r = e;
		if (r?.v === 2 && Array.isArray(r.listings)) return r;
		let i = {
			v: 2,
			listings: [],
			complete: !1,
			pruned: !1,
			hasMore: !0,
			checkedAt: 0
		};
		if (r && nt(r.latest) && r.latest.subjectId === n) {
			let { id: e, startPrice: t, submittedAt: n, copyId: a } = r.latest;
			i.listings.push({
				id: e,
				startPrice: t,
				submittedAt: n,
				copyId: a
			}), r.verifiedId && r.verifiedId !== e && r.verifiedPrice && i.listings.unshift({
				id: r.verifiedId,
				startPrice: r.verifiedPrice
			}), i.checkedAt = r.reconciledAt ?? 0;
		} else {
			let e = t;
			Xe(e?.listing) && e.listing.subjectId === n && i.listings.push(this.serverRow(e.listing));
		}
		return i;
	}
	async readTracked(e, t) {
		let n = t.map((t) => this.key(e, t)), r = await this.local.get(n), i = n.some((e) => r[e] === void 0) ? await (this.legacyIndex ??= this.local.get(Gt).then((e) => e[Gt]).catch(() => {
			this.legacyIndex = void 0;
		})) : void 0;
		return t.map((t, a) => this.decode(r[n[a]], i?.entries?.[`${e}:${t}`], t));
	}
	async tracked(e, t) {
		await this.writes;
		let [n] = await this.readTracked(e, [t]);
		return {
			listings: n.listings,
			hasMore: n.hasMore
		};
	}
	saveState(e, t, n = e.complete, r = e.checkedAt) {
		let i = e.pruned || t.length > 100;
		return {
			v: 2,
			listings: t.slice(0, 100),
			complete: n,
			pruned: i,
			hasMore: !n || i,
			checkedAt: r
		};
	}
	serverRow({ id: e, startPrice: t, endsAt: n, finish: r, state: i, copyId: a, group: o }) {
		return {
			id: e,
			startPrice: t,
			endsAt: n,
			finish: r,
			state: i,
			copyId: a,
			group: o
		};
	}
	async attachMetadata(e, t, n, r) {
		return this.write(async () => {
			r.throwIfAborted();
			let [i] = await this.readTracked(e, [t]), a = !1, o = i.listings.map((e) => {
				let t = n.get(e.id.toLowerCase()), r = t ? Ye(e, t) : e;
				return r !== e && (a = !0), r;
			});
			return r.throwIfAborted(), a && await this.local.set({ [this.key(e, t)]: {
				...i,
				listings: o
			} }), a;
		});
	}
	async record(e, t) {
		let n = /* @__PURE__ */ new Map();
		for (let e of t) {
			let t = n.get(e.subjectId) ?? [];
			t.push(e), n.set(e.subjectId, t);
		}
		n.size && await this.write(async () => {
			let t = [...n.keys()], r = await this.readTracked(e, t), i = {};
			for (let [a, o] of t.entries()) {
				let t = r[a], s = [...t.listings];
				for (let { id: e, startPrice: r, submittedAt: i, copyId: a } of n.get(o)) {
					let n = s.findIndex((t) => t.id === e);
					if (n >= 0) {
						s[n] = {
							...s[n],
							submittedAt: s[n].submittedAt ?? i,
							copyId: s[n].copyId ?? a
						};
						continue;
					}
					let o = i > (s[0]?.submittedAt ?? t.checkedAt), c = s.findIndex((e) => e.submittedAt !== void 0 && e.submittedAt < i);
					s.splice(o ? 0 : c > 0 ? c : s.length, 0, {
						id: e,
						startPrice: r,
						submittedAt: i,
						copyId: a
					});
				}
				i[this.key(e, o)] = this.saveState(t, s);
			}
			await this.local.set(i);
		});
	}
	async observe(e, t) {
		let n = /* @__PURE__ */ new Map();
		for (let e of t) {
			let t = n.get(e.subjectId) ?? [];
			t.push(e), n.set(e.subjectId, t);
		}
		await this.importRows(e, n, Date.now(), !1, new AbortController().signal);
	}
	async importRows(e, t, n, r, i) {
		t.size && await this.write(async () => {
			i.throwIfAborted();
			let a = [...t.keys()], o = await this.readTracked(e, a), s = {};
			for (let [i, c] of a.entries()) {
				let a = o[i], l = t.get(c).map((e) => this.serverRow(e)), u = Xt(a.listings, l), d = a.listings[0], f = !d || l.some((e) => e.id === d.id) && n >= (d.submittedAt ?? a.checkedAt), p = f ? l[0]?.id ?? d?.id : d.id, m = u.findIndex((e) => e.id === p);
				m > 0 && u.unshift(...u.splice(m, 1)), s[this.key(e, c)] = this.saveState(a, u, r, f ? Math.max(n, a.checkedAt) : a.checkedAt);
			}
			i.throwIfAborted(), await this.local.set(s);
		});
	}
	async history(e, t, n, r, i, a) {
		let o = Date.now(), s = await this.batch(e);
		i.throwIfAborted();
		let c = n === "refresh", l = s && qt(s.fetchedAt) ? s : void 0, u = c ? {
			selling: 180,
			sold: 180,
			unsold: 180
		} : a ?? (l ? et(l) : We()), d = await this.ensure(e, u, r, i, c || !!s && !l);
		if (c && K.some((e) => d.counts[e] < Math.min(d.totals[e], 180))) throw Error("Your listing history stopped before the newest auctions were returned.");
		let f = /* @__PURE__ */ new Map(), p = $e(d) && (!c || d.listings.length <= 180);
		f.set(t, []);
		let m = c ? d.listings.slice(0, 180) : d.listings;
		for (let e of m) {
			if (!c && e.subjectId !== t) continue;
			let n = f.get(e.subjectId) ?? [];
			n.push(e), f.set(e.subjectId, n);
		}
		return await this.importRows(e, f, d.startedAt ?? Math.min(o, d.fetchedAt), p, i), c ? void 0 : {
			...d,
			listings: f.get(t)
		};
	}
	async invalidate(e) {
		this.epochs.set(e, (this.epochs.get(e) ?? 0) + 1), await this.write(async () => {
			let t = Kt + e, n = await this.session.get(t);
			Ze(n[t]) && await this.session.set({ [t]: {
				...n[t],
				fetchedAt: 0
			} });
		});
	}
	async saveBatch(e, t, n) {
		await this.write(async () => {
			if (this.epochs.get(e) !== n) return;
			let r = await this.session.get(null), i = Kt + e, a = Object.keys(r).filter((e) => e.startsWith(Kt)), o = JSON.stringify(t).length * 2;
			if (o > 6e6) return;
			let s = a.filter((e) => e !== i).sort((e, t) => Number(r[e]?.fetchedAt ?? 0) - Number(r[t]?.fetchedAt ?? 0));
			o += s.reduce((e, t) => e + JSON.stringify(r[t]).length * 2, 0);
			let c = [];
			for (; o > 6e6 && s.length;) {
				let e = s.shift();
				o -= JSON.stringify(r[e]).length * 2, c.push(e);
			}
			c.length && await this.session.remove(c), await this.session.set({ [i]: t });
		});
	}
	async batch(e) {
		await this.writes;
		let t = Kt + e, n = (await this.session.get(t))[t];
		return Ze(n) ? n : void 0;
	}
	async ensure(e, t, n, r, i = !1) {
		for (r.throwIfAborted(), this.epochs.has(e) || this.epochs.set(e, 0);;) {
			let a = this.epochs.get(e);
			if (!i) {
				let n = await this.batch(e);
				if (r.throwIfAborted(), n && qt(n.fetchedAt) && Jt(n, t)) return n;
			}
			let o = this.pending.get(e);
			if (!o || o.controller.signal.aborted) {
				o = {
					limits: { ...t },
					started: !1,
					controller: new AbortController(),
					users: 0,
					readers: /* @__PURE__ */ new Map(),
					promise: Promise.resolve(void 0)
				};
				let n = o;
				this.pending.set(e, n), n.promise = Promise.resolve().then(async () => {
					n.controller.signal.throwIfAborted(), n.started = !0;
					let t = Date.now(), r = /* @__PURE__ */ new Set(), i;
					for (;;) {
						let e = [...n.readers.keys()].find((e) => !r.has(e));
						if (!e) throw Error("The game tab closed during the listing lookup. Try again.");
						r.add(e);
						try {
							i = await e(n.limits, n.controller.signal);
							break;
						} catch (e) {
							if (n.controller.signal.aborted || !/Receiving end|port closed|tab.*closed|No tab/i.test(String(e))) throw e;
						}
					}
					if (!i || !Ze(i)) throw Error("Your listing history is unavailable.");
					n.controller.signal.throwIfAborted(), i = {
						...i,
						startedAt: t
					};
					let o = await this.batch(e);
					if (o && i.fetchedAt <= o.fetchedAt && (i = {
						...i,
						fetchedAt: o.fetchedAt + 1
					}), o && qt(o.fetchedAt)) {
						for (let e of K) if (n.limits[e] > o.limits[e] && i.counts[e] <= o.counts[e] && i.counts[e] < i.totals[e]) throw Error("Your listing history stopped before all auctions were returned.");
					}
					return await this.saveBatch(e, i, a), i;
				});
				let r = () => {
					this.pending.get(e) === n && this.pending.delete(e);
				};
				n.promise.then(r, r);
			} else if (!o.started) for (let e of K) o.limits[e] = Math.max(o.limits[e], t[e]);
			let s = await this.consume(o, n, r);
			if (r.throwIfAborted(), Jt(s, t)) return s;
			i = !1;
		}
	}
	consume(e, t, n) {
		return e.users++, e.readers.set(t, (e.readers.get(t) ?? 0) + 1), new Promise((r, i) => {
			let a = !1, o = () => {
				if (a) return !1;
				a = !0, n.removeEventListener("abort", s), e.users--;
				let r = e.readers.get(t) - 1;
				return r ? e.readers.set(t, r) : e.readers.delete(t), e.users || e.controller.abort(), !0;
			}, s = () => {
				o() && i(Yt());
			};
			n.addEventListener("abort", s, { once: !0 }), n.aborted ? s() : e.promise.then((e) => {
				o() && r(e);
			}, (e) => {
				o() && i(e);
			});
		});
	}
};
// src/listing-background.ts
function Qt(e) {
	let t = new Zt(chrome.storage.local, chrome.storage.session);
	chrome.runtime.onMessage.addListener((n, r, i) => r.id !== chrome.runtime.id || r.tab?.id === void 0 || r.frameId !== 0 || !r.url?.startsWith("https://kosmora.io/") || !dt(n) || n.op !== "listingCache" && n.op !== "listingSavedPrice" && n.op !== "listingAccountVerified" && n.op !== "listingRecord" && n.op !== "listingCopiesObserved" && n.op !== "listingObserved" ? !1 : ((async () => {
		let { accountKey: r, subjectId: i } = n;
		if (n.op === "listingCopiesObserved") return await t.updateSaleStatus(r, [], [], {
			subjectId: i,
			...n.copies
		}), null;
		if (n.op === "listingAccountVerified") return e.importVerified(r);
		if (n.op === "listingSavedPrice") return e.latest(r, i);
		if (n.op === "listingCache") return t.tracked(r, i);
		let a = /* @__PURE__ */ new Set();
		if (n.op === "listingRecord") {
			let i = n.changes ?? [], o = await e.knownSubjects(r, i).catch(() => []), s = i.length ? await t.updateSaleStatus(r, i, o) : void 0, c = [...n.records], l = [];
			for (let { auctionId: e, submittedAt: t, copyId: r, startPrice: i } of n.receipts ?? []) {
				let n = {
					id: e,
					subjectId: s?.[e]?.subjectId,
					submittedAt: t,
					copyId: r ?? s?.[e]?.copyId,
					startPrice: i
				};
				nt(n) ? c.push(n) : l.push({
					auctionId: e,
					submittedAt: t
				});
			}
			if (!c.length && !l.length) return null;
			for (let e of c) a.add(e.subjectId);
			await e.record(r, c, l), await t.record(r, c);
		} else if (n.op === "listingObserved") {
			if (await t.updateSaleStatus(r, [], n.rows), n.saveHistory === !1) return null;
			let i = await e.observe(r, n.rows);
			i.length && await t.record(r, i), await t.observe(r, n.rows);
			for (let e of n.rows) a.add(e.subjectId);
		}
		let o = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		return await Promise.allSettled(o.flatMap((e) => e.id === void 0 ? [] : [chrome.tabs.sendMessage(e.id, {
			requestId: crypto.randomUUID(),
			op: "listingCacheChanged",
			ids: a.size ? [...a] : void 0,
			accountKey: r
		}, { frameId: 0 })])), null;
	})().then((e) => i({
		requestId: n.requestId,
		ok: !0,
		data: e
	}), (e) => i({
		requestId: n.requestId,
		ok: !1,
		error: W(e)
	})), !0));
}
// src/shared/transfer-receipt.ts
function $t(e) {
	if (!e || typeof e != "object") return;
	let t = e, n = q(t.id);
	if (!n || t.state !== "completed" || typeof t.handle != "string" || !/^\w{1,24}$/.test(t.handle)) return;
	let r = /* @__PURE__ */ new Set(), i = (e) => {
		if (!Array.isArray(e) || e.length > 500) return;
		let t = [];
		for (let n of e) {
			let e = q(n?.instanceId ?? n?.copyId), i = String(n?.subjectId);
			if (!e || !U(i) || r.has(e) || typeof n.veil != "boolean" || typeof n.fullArt != "boolean") return;
			r.add(e), t.push({
				subjectId: i,
				copyId: e,
				veil: n.veil,
				fullArt: n.fullArt
			});
		}
		return t;
	}, a = i(t.sent), o = i(t.received);
	if (a && o && r.size) return {
		id: n,
		handle: t.handle.toLowerCase(),
		state: "completed",
		sent: a,
		received: o
	};
}
// src/shared/market-resolver.ts
function en(e, t, n = 0, r) {
	let i = t?.finish === e ? t : void 0, a = r?.history.finish === e ? r.history : void 0;
	if (!i) return a;
	if (!a) return i;
	let o = r.at >= n ? a : i, s = o === i ? a : i;
	if (o.days !== s.days) return o;
	let c = Math.max(n, r.at) - o.days * 864e5, l = /* @__PURE__ */ new Map();
	for (let t of [o, s]) for (let n of t.sales) n.finish !== e || l.has(n.auctionId) || t === s && (o.complete || !o.count || Date.parse(n.soldAt) < c) || l.set(n.auctionId, n);
	let u = [...l.values()].sort((e, t) => Date.parse(t.soldAt) - Date.parse(e.soldAt)), d = [o.lastSale, s.lastSale].filter((t) => t?.finish === e).sort((e, t) => Date.parse(t.soldAt) - Date.parse(e.soldAt))[0], f = {
		...o,
		sales: u,
		lastSale: d,
		daily: o.daily ?? s.daily
	}, p = Math.max(n, r.at), m = {};
	for (let e of [
		"low",
		"median",
		"high"
	]) {
		if (!o.count) {
			f[e] = null;
			continue;
		}
		let t = i[e] == null ? -1 : i.inheritedAt?.[e] ?? n, s = a[e] == null ? -1 : a.inheritedAt?.[e] ?? r.at, l = Math.max(t, s);
		f[e] = l < c ? null : s >= t ? a[e] : i[e], f[e] !== null && l < p && (m[e] = l);
	}
	return Object.keys(m).length ? f.inheritedAt = m : delete f.inheritedAt, f;
}
function tn(e, t) {
	if (!t) return e;
	let n = en(e.history.finish, t.history, t.at, e);
	return {
		at: Math.max(t.at, e.at),
		history: n
	};
}
// src/shared/finish-ownership.ts
function nn(e, t, n) {
	let r = {};
	for (let i of Be) {
		let a = e[i];
		(a !== void 0 || n) && (r[i] = {
			quantity: a ?? 0,
			at: t,
			exact: n
		});
	}
	return r;
}
function rn(e, t) {
	let n = {}, r = !0;
	for (let t of e) {
		if (t.finishKnown === !1) {
			r = !1;
			continue;
		}
		let e = G(t.variant);
		n[e] = (n[e] ?? 0) + 1;
	}
	return nn(n, t, r);
}
function an(e, t) {
	let n = e;
	for (let r of Be) {
		let i = t[r], a = e?.[r];
		!i || a && (a.at > i.at || !i.exact && a.quantity >= i.quantity || a.at === i.at && a.quantity === i.quantity && a.exact === i.exact) || (n === e && (n = { ...e }), n[r] = i);
	}
	return n;
}
function on(e, t, n, r, i) {
	let a = {}, o = i.filter((e) => !e).length;
	for (let s of Be) {
		let c = e?.[s];
		if (c && c.at > t) {
			a[s] = c;
			continue;
		}
		let l = r.filter((e) => e && G(e) === s).length, u = i.filter((e) => e && G(e) === s).length, d = !!c?.exact && !n && !o && !r.includes(void 0) && c.quantity >= u, f = l + (n ? 0 : Math.max(0, (c?.quantity ?? 0) - u - o));
		(f || d) && (a[s] = {
			at: t,
			quantity: f,
			exact: d
		});
	}
	return a;
}
// src/shared/pricing-card.ts
var sn = [
	"Serial",
	"State",
	"IsInTrade",
	"IsAlbumLocked",
	"IsExclusive",
	"AcquiredAt"
], cn = [
	...sn,
	"OwnedCopyCount",
	"Interest",
	"HasInterest",
	"Readership"
], ln = [
	"LowestListed",
	"ActiveListingCount",
	"HasActiveListings",
	"LowestListingBids"
];
function un(e, t) {
	let n = 0, r;
	for (let i of e) if (!/cancel/i.test(i.state ?? "")) {
		if (i.group !== "unsold") break;
		if (r ??= i.startPrice, ++n >= t) return r;
	}
}
// src/shared/observed-copies.ts
function dn(e, t) {
	let n = (t) => t.subjectId === e.subjectId && t.finishKnown !== !1 && e.variant && G(e.variant) === G(t.variant), r = e.entryIndex;
	if (!e.reveal && r !== void 0) for (let e of t) {
		if (!e?.cards.length) return;
		if (r < e.cards.length) {
			let t = e.cards.filter((e) => e.slot === r);
			if (t.length === 1 && n(t[0])) return {
				card: t[0],
				at: e.at
			};
			break;
		}
		r -= e.cards.length;
	}
	if (t.some((e) => !e?.cards.length)) return;
	let i = t.flatMap((e) => e.cards.map((t) => ({
		card: t,
		at: e.at
	})));
	if (e.reveal && r !== void 0) {
		let e = [
			"Common",
			"Uncommon",
			"Rare",
			"Epic",
			"Legendary",
			"Mythic"
		], t = (e) => e.variant.fullArt ? 2 : +e.variant.veil;
		i.sort(({ card: n }, { card: r }) => t(n) - t(r) || e.indexOf(n.rarity) - e.indexOf(r.rarity) || n.slot - r.slot);
		let a = i[r];
		if (a && n(a.card)) return a;
	}
	let a = i.filter((e) => n(e.card));
	return a.length === 1 ? a[0] : void 0;
}
// src/shared/ownership-observation.ts
function fn(e, t, n, r, i = [], a = []) {
	let o = e?.base ?? {
		at: t,
		ids: e?.ids,
		exact: e?.exact,
		finishes: e?.finishes,
		minimum: e?.minimum ?? 0
	}, s = r && n >= o.at ? {
		...r,
		at: n
	} : o, c = { ...e?.changes };
	for (let [e, t] of Object.entries(c)) t.at <= s.at && s !== o && delete c[e];
	if (n >= s.at) for (let [e, t] of [[a, !1], [i, !0]]) for (let r of e) (!c[r] || n >= c[r].at) && (c[r] = {
		at: n,
		owned: t
	});
	if (!Object.keys(c).length) return {
		minimum: s.minimum,
		ids: s.ids,
		exact: s.exact,
		finishes: s.finishes,
		base: s
	};
	if (s.ids) {
		let e = new Set(s.ids);
		for (let [t, n] of Object.entries(c)) n.owned ? e.add(t) : e.delete(t);
		return {
			minimum: e.size,
			ids: [...e],
			base: s,
			changes: c
		};
	}
	let l = Object.values(c), u = l.filter((e) => e.owned).length;
	return {
		minimum: Math.max(u, s.minimum - (l.length - u)),
		base: s,
		changes: c
	};
}
// src/observation-store.ts
var pn = "kosmore.pricing-collection", mn = 864e5, hn;
function Z() {
	return hn ??= new Promise((e, t) => {
		let n = indexedDB.open(pn, 5);
		n.onupgradeneeded = () => {
			let e = n.result, t = e.objectStoreNames.contains("observed") ? n.transaction.objectStore("observed") : e.createObjectStore("observed", { keyPath: [
				"account",
				"subject",
				"key"
			] });
			t.indexNames.contains("account") || t.createIndex("account", "account"), t.indexNames.contains("byCopy") || t.createIndex("byCopy", ["account", "key"]);
			for (let t of [
				"marketSales",
				"markets",
				"openings",
				"albums",
				"fusionReceipts"
			]) {
				let r = e.objectStoreNames.contains(t) ? n.transaction.objectStore(t) : e.createObjectStore(t);
				t !== "markets" && t !== "openings" || r.indexNames.contains("at") || r.createIndex("at", "at");
			}
		}, n.onsuccess = () => {
			let t = n.result;
			t.onversionchange = () => {
				t.close(), hn = void 0;
			}, t.onclose = () => {
				hn = void 0;
			}, e(t), gn(t).catch(() => {});
		}, n.onerror = () => t(n.error);
	}).catch((e) => {
		throw hn = void 0, e;
	});
}
async function gn(e) {
	let t = "kosmore.observations.pruned", n = Date.now();
	if (Number((await chrome.storage.local.get(t))[t] ?? 0) > n - mn) return;
	let r = n - 90 * mn;
	for (let t of [
		"markets",
		"openings",
		"albums",
		"fusionReceipts"
	]) await new Promise((n, i) => {
		let a = e.transaction(t, "readwrite"), o = a.objectStore(t), s = o.indexNames.contains("at"), c = s ? o.index("at").openCursor(IDBKeyRange.upperBound(r, !0)) : o.openCursor();
		c.onsuccess = () => {
			let e = c.result;
			e && ((s || (t === "fusionReceipts" ? e.value < r : Object.values(e.value).every((e) => e.at < r))) && e.delete(), e.continue());
		}, a.oncomplete = () => n(), a.onabort = () => i(a.error);
	});
	await chrome.storage.local.set({ [t]: n });
}
// src/pricing-collection.ts
function _n(e) {
	return !e || typeof e != "object" || !("items" in e) || !Array.isArray(e.items) ? [] : e.items.flatMap((e) => {
		let t = e?.card, n = Number.isSafeInteger(t?.subjectId) ? String(t.subjectId) : t?.subjectId;
		if (!t || !U(n) || !(Number(e.quantity ?? e.available) > 0 || e.oneCopy === !0)) return [];
		let r = typeof e.veil == "boolean" || t.fullArt === !0 ? {
			veil: e.veil === !0,
			fullArt: !!t.fullArt
		} : void 0;
		return [{
			target: {
				subjectId: n,
				name: typeof t.name == "string" ? t.name : "Card " + t.subjectId,
				rarity: typeof t.rarity == "string" ? t.rarity : void 0,
				variant: r,
				copyId: q(e.copy),
				serial: Number.isSafeInteger(e.serial) ? e.serial : void 0,
				numberOne: typeof e.numberOne == "boolean" ? e.numberOne : typeof t.numberOne == "boolean" ? t.numberOne : Number.isSafeInteger(e.serial) ? e.serial === 1 : void 0
			},
			quantity: Number.isSafeInteger(e.quantity) && e.quantity >= 1 ? e.quantity : 1
		}];
	});
}
function vn(e, t) {
	if (e?.stacks) return e.stacks;
	let n = t?.native, r = n && n.copiesKnown !== !1 ? rn(n.copies, t.at) : void 0;
	if (!e?.ownership || t && t.at > e.at) return r;
	let { finishes: i, minimum: a, exact: o, ids: s } = e.ownership;
	if (!i) return e.source === "fusion" ? {} : r;
	let c = !!(o || s) && Object.values(i).reduce((e, t) => e + t, 0) === a;
	return an(r, nn(i, e.at, c));
}
function yn(e, t, n) {
	let r = e.get([
		t.account,
		t.subject,
		t.key
	]);
	r.onsuccess = () => {
		let i = r.result;
		if (t.ownership) {
			let r = vn(i), a = an(r, t.stacks ?? {}), o = () => {
				if (!i) return;
				let o = Math.max(i.latestGridAt ?? -1, t.at);
				a !== r && n.add(t.subject), (a !== r || o > (i.latestGridAt ?? i.at)) && e.put({
					...i,
					stacks: a,
					latestGridAt: o
				});
			};
			if ((i?.latestGridAt ?? -1) > t.at || (t.source === "collection grid" || t.source === "collection badge") && !t.ownership.exact && i?.ownership && t.ownership.minimum <= i.ownership.minimum || (i?.ownership?.base?.at ?? i?.at ?? -1) > t.at || i?.ownership?.ids && t.ownership.exact && !t.ownership.ids && i.ownership.minimum === t.ownership.minimum && i.at === t.at) return o();
			let s = fn(i?.ownership, i?.at ?? -1, t.at, t.ownership);
			e.put({
				...i && i.at > t.at ? i : t,
				ownership: s,
				stacks: a
			});
		} else if (t.native && i?.native) {
			let n = t.at > i.at ? t : i, r = {
				...n.native,
				copies: n.native.copies.map((e) => ({ ...e }))
			}, a = {};
			function o(e, n, r, o) {
				let s = n == null ? -1 : i.nativeTimes?.[e] ?? i.at;
				r != null && t.at > s ? (o(r), a[e] = t.at) : n != null && (o(n), a[e] = s);
			}
			for (let e of [
				"interested",
				"readership",
				"readershipSource",
				"families",
				"questMember"
			]) o(e, i.native[e], t.native[e], (t) => Object.assign(r, { [e]: t }));
			let s = new Map(i.native.copies.map((e) => [e.id, e])), c = new Map(t.native.copies.map((e) => [e.id, e]));
			for (let e of r.copies) {
				let t = s.get(e.id), n = c.get(e.id);
				for (let r of [
					"serial",
					"numberOne",
					"lockedInAlbum",
					"exclusive",
					"inTrade",
					"acquiredAt",
					"variant"
				]) {
					let i = (e) => r === "variant" && e?.finishKnown === !1 ? void 0 : e?.[r];
					o(e.id + ":" + r, i(t), i(n), (t) => {
						Object.assign(e, { [r]: t }), r === "variant" && delete e.finishKnown;
					});
				}
			}
			e.put({
				...n,
				native: r,
				nativeTimes: a
			});
		} else if (t.target && i?.target && !i.removed) {
			let n = { ...i.target }, r = { ...i.fieldTimes }, a = { ...i.fieldSources }, o = !1;
			for (let [e, s] of Object.entries(t.target)) {
				let c = e, l = i.target[c] === void 0 ? -1 : r[c] ?? i.at;
				s === void 0 || l >= t.at || c === "name" && s === "Card " + t.subject && i.target.name !== s || (Object.assign(n, { [c]: s }), r[c] = t.at, a[c] = t.source, o = !0);
			}
			if (!o) return;
			for (let e of Object.keys(i.target)) i.target[e] !== void 0 && (r[e] ??= i.at, a[e] ??= i.source ?? "collection grid");
			e.put({
				...t,
				at: Math.max(i.at, t.at),
				target: n,
				fieldTimes: r,
				fieldSources: a
			});
		} else {
			if (i && i.at >= t.at) return;
			e.put(t);
		}
		n.add(t.subject);
	};
}
async function bn(e, t, n, r, i = !1, a) {
	let o = [];
	if (n) {
		let n = je(r), i = {};
		for (let e of n.copies) {
			if (e.finishKnown === !1) continue;
			let t = G(e.variant);
			i[t] = (i[t] ?? 0) + 1;
		}
		for (let e of n.copies) e.numberOne === void 0 && e.serial !== void 0 && (e.numberOne = e.serial === 1);
		o.push({
			account: e,
			at: t,
			subject: n.subjectId,
			key: "details",
			source: "collection detail",
			native: n
		}), o.push({
			account: e,
			at: t,
			subject: n.subjectId,
			key: "ownership",
			stacks: rn(n.copies, t),
			source: "collection detail",
			ownership: {
				minimum: n.copies.length,
				finishes: i,
				ids: n.copies.map((e) => e.id.toLowerCase())
			}
		});
	} else {
		let n = /* @__PURE__ */ new Map();
		for (let { target: s, quantity: c } of _n(r)) {
			if (!a) {
				let e = n.get(s.subjectId) ?? {
					quantity: 0,
					copies: /* @__PURE__ */ new Set(),
					finishes: /* @__PURE__ */ new Map()
				};
				if (e.quantity = Math.max(e.quantity, c), s.variant) {
					let t = G(s.variant);
					e.finishes.set(t, Math.max(e.finishes.get(t) ?? 0, c));
				}
				s.copyId && e.copies.add(s.copyId), n.set(s.subjectId, e);
			}
			o.push({
				account: e,
				at: t,
				subject: s.subjectId,
				source: i ? "collection badge" : "collection grid",
				key: s.copyId ?? "group:" + (s.variant ? G(s.variant) : "unknown"),
				target: s
			});
		}
		if (a) for (let n of a) {
			let { subject: r, at: a, minimum: s, finishes: c, exact: l, ids: u } = n;
			!U(r) || !Number.isSafeInteger(a) || a > t || !Number.isSafeInteger(s) || s < 1 || o.push({
				account: e,
				at: a,
				subject: r,
				key: "ownership",
				source: i ? "collection badge" : "collection grid",
				stacks: n.stacks,
				ownership: {
					minimum: s,
					exact: l,
					finishes: c,
					ids: u
				}
			});
		}
		else for (let [r, { quantity: a, copies: s, finishes: c }] of n) o.push({
			account: e,
			at: t,
			subject: r,
			key: "ownership",
			stacks: nn(Object.fromEntries(c), t, !1),
			ownershipFinish: c.size === 1 ? [...c.keys()][0] : void 0,
			source: i ? "collection badge" : "collection grid",
			ownership: {
				finishes: Object.fromEntries(c),
				minimum: Math.max(a, s.size, [...c.values()].reduce((e, t) => e + t, 0))
			}
		});
	}
	if (!o.length) return [];
	let s = /* @__PURE__ */ new Set(), c = await Z();
	return await new Promise((e, t) => {
		let n = c.transaction("observed", "readwrite"), r = n.objectStore("observed");
		for (let e of o) yn(r, e, s);
		n.oncomplete = () => e(), n.onabort = () => t(n.error);
	}), [...s];
}
async function xn(e, t, n) {
	let r = t.sales, i = !1, a = await Z();
	return await new Promise((o, s) => {
		let c = a.transaction(["marketSales", "markets"], "readwrite"), l = c.objectStore("markets"), u = [e, t.finish], d = l.get(u);
		d.onsuccess = () => {
			let e = tn({
				at: n,
				history: t
			}, d.result);
			i ||= JSON.stringify(d.result?.history) !== JSON.stringify(e.history), (i || e.at !== d.result?.at) && l.put(e, u);
		};
		let f = c.objectStore("marketSales"), p = f.get(e);
		p.onsuccess = () => {
			let t = p.result ?? [], n = !1;
			for (let e of r) {
				let r = t.findIndex((t) => t.finish === e.finish && !!t.numberOne == !!e.numberOne);
				r < 0 ? (t.push(e), n = !0) : Date.parse(t[r].soldAt) < Date.parse(e.soldAt) && (t[r] = e, n = !0);
			}
			n && (f.put(t, e), i = !0);
		}, c.oncomplete = () => o(), c.onabort = () => s(c.error);
	}), i;
}
async function Sn(e) {
	let t = await Z();
	return new Promise((n, r) => {
		let i = t.transaction("marketSales").objectStore("marketSales").get(e);
		i.onsuccess = () => n(i.result ?? []), i.onerror = () => r(i.error);
	});
}
async function Cn(e, t) {
	let n = await Z();
	return new Promise((r, i) => {
		let a = n.transaction(e).objectStore(e).get(t);
		a.onsuccess = () => r(a.result), a.onerror = () => i(a.error);
	});
}
async function wn(e) {
	let t = (await Z()).transaction("markets").objectStore("markets");
	return Promise.all(e.map((e) => new Promise((n, r) => {
		let i = t.getAll(IDBKeyRange.bound([e], [e, []]), 3);
		i.onsuccess = () => n(i.result), i.onerror = () => r(i.error);
	})));
}
function Tn(e, t) {
	return Cn("markets", [e, t]);
}
function En(e, t, n) {
	return Cn("observed", [
		e,
		t,
		n
	]);
}
function Dn(e, t) {
	return Cn("openings", [e, t.toLowerCase()]);
}
async function On(e, t, n) {
	let r = Ne(t);
	if (!r.length) return [];
	let i = [e, r[0].openingId.toLowerCase()], a = await Z();
	return new Promise((o, s) => {
		let c = a.transaction(["openings", "observed"], "readwrite"), l = c.objectStore("openings"), u = l.get(i), d = /* @__PURE__ */ new Set();
		u.onsuccess = () => {
			if (!(u.result?.cards?.length && (u.result.completed || u.result.cards.length >= r.length))) {
				l.put({
					at: n,
					cards: r,
					completed: z(t).state === "presentation_complete"
				}, i);
				for (let t of r) {
					d.add(t.subjectId);
					let r = t.instanceId.toLowerCase();
					yn(c.objectStore("observed"), {
						account: e,
						subject: t.subjectId,
						source: "pack opening",
						key: r,
						at: n,
						target: {
							subjectId: t.subjectId,
							name: "Card " + t.subjectId,
							copyId: r,
							rarity: t.rarity,
							variant: t.finishKnown === !1 ? void 0 : t.variant,
							serial: t.serial,
							numberOne: t.serial === void 0 ? void 0 : t.serial === 1
						}
					}, d);
				}
			}
		}, c.oncomplete = () => o([...d]), c.onabort = () => s(c.error);
	});
}
function kn(e, t) {
	if (!e || typeof e != "object") return;
	let n = z(e), r = n.card && typeof n.card == "object" ? z(n.card) : n, i = String(n.subjectId ?? r.subjectId ?? "");
	if (!U(i)) return;
	let a = n.veil ?? r.veil;
	return {
		subjectId: i,
		name: typeof r.name == "string" ? r.name : "Card " + i,
		rarity: typeof r.rarity == "string" ? r.rarity : void 0,
		copyId: q(n.instanceId ?? n.copyId ?? n.copy),
		variant: t || typeof a == "boolean" || r.fullArt === !0 ? {
			veil: a === !0,
			fullArt: r.fullArt === !0
		} : void 0,
		serial: typeof n.serial == "number" && Number.isSafeInteger(n.serial) ? n.serial : void 0
	};
}
function An(e, t) {
	return Cn("albums", [e, t]);
}
function jn(e, t) {
	let n = "", r = 0, i = /* @__PURE__ */ new Set(), a = [];
	for (; n !== null && !i.has(n);) {
		let o = e?.["p:" + n];
		if (!o || o.at < r) break;
		i.add(n), r = o.at;
		for (let { target: e } of o.items) e.subjectId === t.subjectId && e.variant && t.variant && G(e.variant) === G(t.variant) && a.push(e);
		n = o.next;
	}
	return a.length === 1 ? a[0] : void 0;
}
async function Mn(e, t, n, r) {
	let i = z(r);
	if (i.owner !== void 0 && String(i.owner).toLowerCase() !== e || !Array.isArray(i.items) || typeof i.cursor != "string" || i.next !== null && typeof i.next != "string") return [];
	let a = i.cursor, o = {
		at: n,
		next: i.next,
		items: i.items.flatMap((e, t) => {
			let n = kn(e, !0);
			return n ? [{
				target: n,
				slot: t
			}] : [];
		})
	}, s = await Z(), c = /* @__PURE__ */ new Set();
	return new Promise((r, i) => {
		let l = s.transaction(["albums", "observed"], "readwrite"), u = l.objectStore("albums"), d = [e, t], f = u.get(d);
		f.onsuccess = () => {
			let t = f.result ?? {};
			if (!((t["p:" + a]?.at ?? -1) >= n || (t["p:"]?.at ?? -1) > n)) {
				for (let [e, r] of Object.entries(t)) (e === "p:" + a || !a && r.at <= n) && (r.items.forEach(({ target: e }) => c.add(e.subjectId)), delete t[e]);
				t["p:" + a] = o, u.put(t, d);
				for (let { target: t } of o.items) c.add(t.subjectId), t.copyId && yn(l.objectStore("observed"), {
					account: e,
					subject: t.subjectId,
					key: t.copyId,
					at: n,
					source: "album",
					target: t
				}, c);
			}
		}, l.oncomplete = () => r([...c]), l.onabort = () => i(l.error);
	});
}
async function Nn(e, t, n, r) {
	let i = z(n);
	if (!Array.isArray(i.cards) || !Array.isArray(i.consumed)) return [];
	let a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Set(), s = i.inputsComplete !== !0;
	for (let [e, t] of [[i.cards, !0], [i.consumed, !1]]) for (let n of e) {
		let e = kn(n, !1);
		if (!e) {
			let e = !t && q(typeof n == "string" ? n : n?.instanceId ?? n?.copyId ?? n?.copy);
			e ? o.add(e) : t || (s = !0);
			continue;
		}
		let r = a.get(e.subjectId) ?? {
			gained: [],
			lost: []
		};
		(t ? r.gained : r.lost).push(e), a.set(e.subjectId, r);
	}
	if (o.size) {
		let t = await Z();
		await new Promise((n, r) => {
			let i = t.transaction("observed"), s = i.objectStore("observed");
			function c(e, t) {
				if (!o.delete(t)) return;
				let n = a.get(e.subject) ?? {
					gained: [],
					lost: []
				};
				n.lost.push({
					subjectId: e.subject,
					copyId: t,
					name: "Card " + e.subject,
					variant: e.target?.variant
				}), a.set(e.subject, n);
			}
			let l = o.size;
			for (let t of o) {
				let n = s.index("byCopy").get([e, t]);
				n.onsuccess = () => {
					if (n.result && c(n.result, t), --l || !o.size) return;
					let r = s.index("byCopy").openCursor([e, "details"]);
					r.onsuccess = () => {
						if (!r.result) return;
						let e = r.result.value;
						for (let t of e.native?.copies ?? []) c(e, t.id.toLowerCase());
						o.size && r.result.continue();
					};
				};
			}
			i.oncomplete = () => n(), i.onabort = () => r(i.error);
		});
	}
	if (!a.size) return [];
	let c = await Z(), l = /* @__PURE__ */ new Set(), u = [...a.values()], d = (e) => e.flatMap((e) => e.copyId ? [e.copyId] : []).sort()[0], f = d(u.flatMap((e) => e.gained)), p = r ?? f ?? d(u.flatMap((e) => e.lost));
	return new Promise((n, r) => {
		let i = c.transaction(["observed", "fusionReceipts"], "readwrite"), u = i.objectStore("observed");
		function d() {
			for (let [n, { gained: r, lost: i }] of a) {
				let a = [
					e,
					n,
					"ownership"
				], c = u.get(a), d = u.get([
					e,
					n,
					"details"
				]);
				d.onsuccess = () => {
					let a = c.result, f = d.result;
					if (!a && !f && !r.length && !i.some((e) => e.copyId)) return;
					let p = a?.at ?? f?.at ?? -1, m = f?.native?.copiesKnown === !1 ? void 0 : f?.native?.copies.map((e) => e.id.toLowerCase()), h = a?.ownership ?? (m && {
						ids: m,
						minimum: m.length
					}), g = s || o.size > 0 || [...r, ...i].some((e) => !e.copyId), _ = [], v = [];
					for (let r of i) r.copyId && (v.push(r.copyId), yn(u, {
						account: e,
						subject: n,
						key: r.copyId,
						at: t,
						source: "fusion",
						removed: !0
					}, l));
					for (let i of r) i.copyId && (_.push(i.copyId), yn(u, {
						account: e,
						subject: n,
						key: i.copyId,
						at: t,
						source: "fusion",
						target: i
					}, l));
					if (t < (a?.ownership?.base?.at ?? p)) return;
					let y = fn(h, p, t, g ? { minimum: +!!r.length } : void 0, _, v);
					u.put({
						account: e,
						subject: n,
						key: "ownership",
						at: Math.max(p, t),
						source: "fusion",
						stacks: on(vn(a, f), t, g, r.filter((e) => !e.copyId || !h?.ids?.includes(e.copyId)).map((e) => e.variant), i.filter((e) => !e.copyId || !h?.ids || h.ids.includes(e.copyId)).map((e) => {
							let t = f?.native?.copies.find((t) => t.id.toLowerCase() === e.copyId);
							return e.variant ?? (t?.finishKnown === !1 ? void 0 : t?.variant);
						})),
						ownership: y
					}), l.add(n);
				};
			}
		}
		if (p) {
			let n = i.objectStore("fusionReceipts"), r = [
				e,
				p,
				f ? "gained" : "lost"
			], a = n.get(r);
			a.onsuccess = () => {
				a.result === void 0 && (n.put(t, r), d());
			};
		} else d();
		i.oncomplete = () => n([...l]), i.onabort = () => r(i.error);
	});
}
var Pn = /* @__PURE__ */ new Map(), Fn;
function In(e, t) {
	if (!t.length) return;
	let n = Pn.get(e) ?? /* @__PURE__ */ new Set();
	t.forEach((e) => n.add(e)), Pn.set(e, n), Fn ??= setTimeout(() => {
		Fn = void 0;
		let e = [...Pn];
		Pn.clear();
		for (let [t, n] of e) chrome.runtime.sendMessage({
			op: "policyObservationsChanged",
			account: t,
			ids: [...n]
		}).catch(() => {});
		chrome.tabs.query({ url: "https://kosmora.io/*" }).then((t) => Promise.allSettled(t.flatMap((t) => t.id === void 0 ? [] : e.map(([e, n]) => chrome.tabs.sendMessage(t.id, {
			op: "policyObservationsChanged",
			account: e,
			ids: [...n]
		}, { frameId: 0 }))))).catch(() => {});
	}, 25);
}
function Ln(e, t) {
	let n = e?.native, r = t?.ownership;
	if (!e || !n || !t || t.at <= e.at || !r?.exact) return n;
	let i = r.ids && new Set(r.ids), a = {};
	for (let e of n.copies) {
		if (e.finishKnown === !1) continue;
		let t = G(e.variant);
		a[t] = (a[t] ?? 0) + 1;
	}
	let o = n.copies.filter((e) => {
		if (i) return i.has(e.id.toLowerCase());
		if (e.finishKnown === !1) return n.copies.length <= r.minimum;
		let t = G(e.variant);
		return (a[t] ?? 0) <= (r.finishes?.[t] ?? 0);
	});
	return o.length === n.copies.length && o.length === r.minimum ? n : {
		...n,
		copies: o,
		copiesKnown: !1
	};
}
async function Rn(e, t) {
	let [n, r, i, a] = await Promise.all([
		En(e, t.subjectId, "details"),
		En(e, t.subjectId, "ownership"),
		t.albumId ? An(e, t.albumId) : void 0,
		Promise.all((t.openingIds ?? []).map((t) => Dn(e, t)))
	]), o = dn(t, a), s = t.copyId ?? jn(i, t)?.copyId ?? o?.card.instanceId, c = r?.ownership, l = n?.at ?? -1, u = c?.ids && r.at >= l ? new Set(c.ids) : void 0, d = /* @__PURE__ */ new Map(), f = Ln(n, r);
	for (let e of f?.copies ?? []) {
		let t = e.id.toLowerCase();
		(!u || u.has(t)) && d.set(t, e);
	}
	let p = new Set(u ? [...u].filter((e) => !d.has(e)) : []);
	for (let [e, t] of Object.entries(c?.changes ?? {})) t.at < l || (t.owned ? p.add(e) : d.delete(e));
	s && p.add(s.toLowerCase());
	let m = Math.max(l, r?.at ?? -1);
	await Promise.all([...p].map(async (n) => {
		let i = await En(e, t.subjectId, n);
		if (!i || i.at < l) return;
		if (m = Math.max(m, i.at), i.removed) {
			d.delete(n);
			return;
		}
		if (u && !u.has(n) && r.at >= i.at || c?.exact && i.at < r.at && !d.has(n)) return;
		let a = d.get(n), o = i.target, s = o?.variant ?? a?.variant ?? (t.copyId?.toLowerCase() === n ? t.variant : void 0);
		o && s && d.set(n, {
			...a,
			id: n,
			subjectId: t.subjectId,
			state: a?.state ?? "unknown",
			variant: s,
			serial: o.serial ?? a?.serial
		});
	}));
	let h = u ? [...u].every((e) => d.has(e)) && d.size === u.size : !!n?.native && n.native.copiesKnown !== !1 && (!r || r.at <= l);
	return {
		copies: [...d.values()],
		at: m,
		complete: h,
		superseded: f !== n?.native,
		id: s,
		openingKnown: a.length > 0 && a.every(Boolean)
	};
}
async function zn(e, t, n, r) {
	if (n === "fusion") return Nn(e, t, r);
	if (n === "sale" && Xe(r) && r.copyId && r.state === "sold" && r.group === "sold" && Date.parse(r.endsAt) <= t) return Nn(e, Date.parse(r.endsAt), {
		cards: [],
		consumed: [{
			subjectId: r.subjectId,
			copyId: r.copyId,
			veil: r.finish === "veil",
			fullArt: r.finish === "fullart"
		}],
		inputsComplete: !0
	}, "sale:" + r.id);
	let i = n === "transfer" ? $t(r) : void 0;
	return i && i.handle === e ? Nn(e, t, {
		cards: i.received,
		consumed: i.sent,
		inputsComplete: !0
	}, "transfer:" + i.id) : [];
}
async function Bn(e, t, n, r) {
	let i = Ne(t);
	if (!i.length || new Set(i.map((e) => e.slot)).size !== i.length || new Set(i.map((e) => e.instanceId.toLowerCase())).size !== i.length) return [];
	let a = await On(e, t, n);
	if (!r || z(t).state !== "presentation_complete") return a;
	let o = await Nn(e, n, {
		cards: z(t).cards,
		consumed: [],
		inputsComplete: !0
	}, "opening:" + i[0].openingId.toLowerCase());
	return [.../* @__PURE__ */ new Set([...o, ...a])];
}
function Vn() {
	chrome.runtime.onMessage.addListener((e, t, n) => t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") ? !1 : e?.op === "tooltipObservation" && /^[a-z0-9_]{1,24}$/.test(e.account) && U(e.target?.subjectId) ? (Rn(e.account, e.target).then(n, () => n(null)), !0) : e?.op === "cachedOpening" && /^[a-z0-9_]{1,24}$/.test(e.account) && q(e.id) ? (Dn(e.account, e.id).then(n, () => n(null)), !0) : e?.op === "marketSamples" && U(e.id) ? (wn([e.id]).then(([e]) => n(e), () => n([])), !0) : e?.op === "cachedMarketSales" && U(e.id) ? (Sn(e.id).then(n, () => n([])), !0) : e?.op === "marketSalesObserved" && U(e.id) && rt(e.finish) && Number.isSafeInteger(e.at) && e.at <= Date.now() ? (Promise.resolve().then(() => xn(e.id, Me(e.raw, e.finish), e.at)).then((t) => {
		t && In("", [e.id]), n(!0);
	}, () => n(!1)), !0) : e?.op !== "cardResponseObserved" && e?.op !== "pricingCollectionObserved" && e?.op !== "pricingOpeningObserved" || !/^[a-z0-9_]{1,24}$/.test(e.account) || !Number.isSafeInteger(e.at) || e.at > Date.now() ? !1 : ((e.op === "cardResponseObserved" ? e.source === "album" && q(e.album) ? Mn(e.account, e.album.toLowerCase(), e.at, e.raw) : zn(e.account, e.at, e.source, e.raw) : e.op === "pricingOpeningObserved" ? Bn(e.account, e.raw, e.at, e.acquired === !0) : bn(e.account, e.at, e.detail, e.raw, e.displayed === !0, e.counts)).then((t) => {
		In(e.account, t), n(!0);
	}, () => n(!1)), !0));
}
// src/shared/retry-delay.ts
function Hn(e, t, n = 15e3) {
	let r = e?.trim(), i = r && /^\d+(?:\.\d+)?$/.test(r) ? Number(r) * 1e3 : r ? Date.parse(r) - Date.now() : NaN;
	return Number.isFinite(i) && i > 0 ? Math.max(1e3, i) : typeof t == "number" && Number.isFinite(t) && t > 0 ? Math.max(1e3, t * 1e3) : n;
}
// src/listing-history-store.ts
var Un = () => ({
	cursor: 0,
	uploaded: 0,
	erasedAt: 0
}), Wn = 2 ** 53 - 1, Q = (e) => "local:" + e;
function $(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
var Gn = class {
	database;
	imports = /* @__PURE__ */ new Map();
	open() {
		return this.database ??= new Promise((e, t) => {
			let n = indexedDB.open("kosmore.confirmed-listings", 2);
			n.onupgradeneeded = (e) => {
				if (e.oldVersion < 1) {
					let e = n.result.createObjectStore("records", {
						keyPath: "seq",
						autoIncrement: !0
					});
					e.createIndex("auction", ["owner", "id"], { unique: !0 }), e.createIndex("latest", [
						"owner",
						"subjectId",
						"submittedAt",
						"id"
					]), e.createIndex("outbox", ["owner", "seq"]), n.result.createObjectStore("state");
				}
				n.transaction.objectStore("records").createIndex("copy", [
					"owner",
					"copyId",
					"submittedAt"
				]);
			}, n.onsuccess = () => e(n.result), n.onerror = () => t(n.error);
		}).catch((e) => {
			throw this.database = void 0, e;
		});
	}
	async transaction(e, t) {
		let n = (await this.open()).transaction(["records", "state"], e), r = new Promise((e, t) => {
			n.oncomplete = () => e(), n.onabort = () => t(n.error ?? /* @__PURE__ */ Error("Listing history transaction aborted."));
		});
		try {
			let e = await t(n.objectStore("records"), n.objectStore("state"));
			return await r, e;
		} catch (e) {
			try {
				n.abort();
			} catch {}
			throw await r.catch(() => {}), e;
		}
	}
	async insert(e, t, n, r = !1, i) {
		for (let a of n) {
			let n = a.id.toLowerCase();
			await $(e.index("auction").getKey([t, n])) || await $(e.add({
				id: n,
				subjectId: a.subjectId,
				startPrice: a.startPrice,
				...a.finish && { finish: a.finish },
				submittedAt: a.submittedAt,
				copyId: a.copyId,
				owner: t,
				legacy: r,
				epoch: i
			}));
		}
	}
	capture(e, t, n, r) {
		return this.transaction("readwrite", async (i, a) => {
			let o = r ? await $(a.get(r)) : void 0, s = o?.generation === void 0 ? void 0 : JSON.stringify([r, o.generation]);
			if (await this.insert(i, Q(e), t, !1, s), !n.length) return;
			let c = "receipts:" + e, l = await $(a.get(c)) ?? /* @__PURE__ */ new Map();
			for (let e of n) l.has(e.auctionId) || l.set(e.auctionId, e.submittedAt);
			await $(a.put(l, c));
		});
	}
	resolveReceipts(e, t) {
		return this.transaction("readwrite", async (n, r) => {
			let i = "receipts:" + e, a = await $(r.get(i)), o = [];
			if (!a?.size) return o;
			for (let e of t) {
				let t = e.id.toLowerCase(), n = a.get(t);
				n && (a.delete(t), o.push({
					id: t,
					submittedAt: n,
					subjectId: e.subjectId,
					startPrice: e.startPrice,
					finish: e.finish,
					copyId: e.copyId
				}));
			}
			return o.length && (await this.insert(n, Q(e), o), await $(r.put(a, i))), o;
		});
	}
	importVerified(e) {
		let t = this.imports.get(e);
		if (t) return t;
		let n = this.importLegacy(e).catch((t) => {
			throw this.imports.delete(e), t;
		});
		return this.imports.set(e, n), n;
	}
	async importLegacy(e) {
		let t = "import:" + e;
		if (await this.transaction("readonly", (e, n) => $(n.get(t)))) return;
		let n = await chrome.storage.local.get(null), r = "kosmore.listingRecord." + e + ".", i = [];
		function a(e, t) {
			if (!t || typeof t != "object") return;
			let n = {
				...t,
				subjectId: e
			};
			nt(n) && i.push(n);
		}
		for (let [e, t] of Object.entries(n)) {
			if (!e.startsWith(r) || !t || typeof t != "object") continue;
			let n = e.slice(r.length);
			if ("latest" in t && a(n, t.latest), "listings" in t && Array.isArray(t.listings)) for (let e of t.listings) a(n, e);
		}
		let o = n[Gt];
		for (let [t, n] of Object.entries(o?.entries ?? {})) t.startsWith(e + ":") && a(t.slice(e.length + 1), n?.listing);
		await this.transaction("readwrite", async (n, r) => {
			await $(r.get(t)) || (await this.insert(n, Q(e), i, !0), await $(r.put(!0, t)));
		});
	}
	async knownSubjects(e, t, n) {
		return await this.importVerified(e), this.transaction("readonly", async (r, i) => {
			let a = await $(i.get("cutoff:" + e)) ?? 0, o = [Q(e), ...t ? [t] : []], s = [];
			for (let { auctionId: e, relistOf: t, copyId: i } of n) for (let n of o) {
				let o;
				if (o = await $(r.index("auction").get([n, t ?? e])), (!o || o.submittedAt <= a) && i) {
					let e = IDBKeyRange.bound([
						n,
						i,
						a + 1
					], [
						n,
						i,
						Wn
					]);
					o = (await $(r.index("copy").openCursor(e, "prev")))?.value;
				}
				if (o && o.submittedAt > a) {
					s.push({
						id: e,
						subjectId: o.subjectId,
						...o.finish && { finish: o.finish },
						copyId: i ?? o.copyId
					});
					break;
				}
			}
			return s;
		});
	}
	async latest(e, t, n) {
		return await this.importVerified(e), this.transaction("readonly", async (r, i) => {
			let a = await $(i.get("cutoff:" + e)) ?? 0;
			return (await Promise.all([Q(e), ...t ? [t] : []].map(async (e) => {
				let t = IDBKeyRange.bound([
					e,
					n,
					a + 1
				], [
					e,
					n,
					Wn,
					[]
				]);
				return (await $(r.index("latest").openCursor(t, "prev")))?.value;
			}))).filter((e) => !!e).sort((e, t) => t.submittedAt - e.submittedAt || (e.id < t.id ? 1 : e.id > t.id ? -1 : 0))[0];
		});
	}
	state(e) {
		return this.transaction("readonly", async (t, n) => await $(n.get(e)) ?? Un());
	}
	pending(e, t) {
		return this.transaction("readonly", (n) => $(n.index("outbox").getAll(IDBKeyRange.bound([Q(e), t + 1], [Q(e), Wn]), 40)));
	}
	acknowledge(e, t, n) {
		return this.transaction("readwrite", async (r, i) => {
			let a = await $(i.get(e));
			a?.generation === t && await $(i.put({
				...a,
				uploaded: Math.max(a.uploaded, n)
			}, e));
		});
	}
	apply(e, t, n) {
		return this.transaction("readwrite", async (r, i) => {
			let a = await $(i.get(e)) ?? Un();
			if (a.generation !== void 0 && n.generation < a.generation) return !1;
			let o = a.generation !== n.generation;
			if (!o && a.cursor > n.cursor) return !1;
			if (o && n.erasedAt) {
				let o = r.index("outbox");
				for (let r of [e, Q(t)]) {
					let t = IDBKeyRange.bound([r, 0], [r, Wn]), i = o.openCursor(t);
					await new Promise((t, o) => {
						i.onerror = () => o(i.error), i.onsuccess = () => {
							let o = i.result;
							o ? ((r === e || o.value.legacy || a.generation !== void 0 && o.value.epoch === JSON.stringify([e, a.generation]) || o.value.submittedAt <= n.erasedAt) && o.delete(), o.continue()) : t();
						};
					});
				}
				await $(i.put(!0, "import:" + t));
				let s = "receipts:" + t, c = await $(i.get(s));
				if (c) {
					for (let [e, t] of c) t <= n.erasedAt && c.delete(e);
					await $(i.put(c, s));
				}
				let l = await $(i.get("cutoff:" + t)) ?? 0;
				await $(i.put(Math.max(l, n.erasedAt), "cutoff:" + t));
			}
			await this.insert(r, e, n.records);
			for (let e of n.records) {
				let n = await $(r.index("auction").get([Q(t), e.id]));
				n && (n.submittedAt !== e.submittedAt || n.startPrice !== e.startPrice || n.subjectId !== e.subjectId) && await $(r.put({
					...n,
					subjectId: e.subjectId,
					startPrice: e.startPrice,
					submittedAt: e.submittedAt
				}));
			}
			return await $(i.put({
				...a,
				generation: n.generation,
				cursor: n.cursor,
				erasedAt: n.erasedAt
			}, e)), !!n.records.length || o && !!n.erasedAt;
		});
	}
}, Kn = "/v1/me/listing-history", qn = "kosmore.listing-history", Jn = (e) => typeof e == "number" && Number.isSafeInteger(e) && e >= 0;
function Yn(e) {
	if (!e || !Jn(e.generation) || !Jn(e.cursor) || !Jn(e.erasedAt) || typeof e.hasMore != "boolean" || !Array.isArray(e.records) || !e.records.every(nt)) throw Error("Services returned invalid listing history.");
	return e;
}
var Xn = class {
	link;
	store = new Gn();
	work = Promise.resolve();
	queued = /* @__PURE__ */ new Map();
	retry = /* @__PURE__ */ new Map();
	constructor(e) {
		this.link = e;
	}
	install() {
		let e = async () => {
			chrome.alarms && !await chrome.alarms.get(qn) && await chrome.alarms.create(qn, { periodInMinutes: 5 });
		};
		e().catch(() => {}), chrome.runtime.onStartup?.addListener(() => {
			e().catch(() => {}), this.schedule();
		}), chrome.alarms?.onAlarm.addListener((e) => {
			e.name === qn && chrome.tabs.query({ url: "https://kosmora.io/*" }).then((e) => {
				e.length && this.schedule();
			});
		});
	}
	serial(e) {
		let t = this.work.then(e);
		return this.work = t.then(() => {}, () => {}), t;
	}
	schedule(e) {
		this.link().then((t) => {
			if (!t || e && e !== t.handle) return;
			let n = this.queued.get(t.scope);
			if (this.queued.set(t.scope, !!n || e === void 0), n === void 0) return this.serial(async () => {
				let e = this.queued.get(t.scope);
				this.queued.delete(t.scope), (this.retry.get(t.scope) ?? 0) > Date.now() || t.signal.aborted || await this.sync(t, e);
			});
		}).catch(() => {});
	}
	importVerified(e) {
		return this.store.importVerified(e);
	}
	async knownSubjects(e, t) {
		let n = t.filter((e) => !e.subjectId && (e.copyId || e.relistOf));
		if (!n.length) return [];
		let r = await this.link(), i = r?.handle === e, a = await this.store.knownSubjects(e, i ? r.scope : void 0, n);
		return i && r.signal.throwIfAborted(), a;
	}
	async latest(e, t) {
		let n = await this.link(), r = n?.handle === e, i = await this.store.latest(e, r ? n.scope : void 0, t);
		if (r && n.signal.throwIfAborted(), !i) return;
		let { id: a, subjectId: o, startPrice: s, submittedAt: c, copyId: l } = i;
		return {
			id: a,
			subjectId: o,
			startPrice: s,
			submittedAt: c,
			copyId: l
		};
	}
	async record(e, t, n = []) {
		let r = await this.link().catch(() => void 0);
		await this.store.capture(e, t, n, r?.handle === e ? r.scope : void 0), t.length && this.schedule(e);
	}
	async observe(e, t) {
		let n = await this.store.resolveReceipts(e, t);
		return n.length && this.schedule(e), n;
	}
	async checked(e, t, n, r) {
		e.signal.throwIfAborted();
		let i = await e.request(t, n, r);
		if (e.signal.throwIfAborted(), !i.ok) {
			let t = Hn(i.headers.get("Retry-After"));
			throw (i.status === 429 || i.status === 503 || i.status === 404) && this.retry.set(e.scope, Date.now() + Math.max(3e5, t)), Error("Listing history is unavailable (HTTP " + i.status + ").");
		}
		return i;
	}
	async changed(e) {
		let t = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		await Promise.allSettled(t.filter((e) => e.id !== void 0).map((t) => chrome.tabs.sendMessage(t.id, {
			op: "confirmedListingsChanged",
			account: e
		}, { frameId: 0 })));
	}
	async pull(e) {
		let t = await this.store.state(e.scope), n = !1;
		do {
			let r = new URLSearchParams({ after: String(t.cursor) });
			t.generation !== void 0 && r.set("generation", String(t.generation));
			let i = Yn(await (await this.checked(e, Kn + "/changes?" + r)).json());
			if (i.hasMore && (!i.records.length || i.generation === t.generation && i.cursor <= t.cursor)) throw Error("Listing history cursor did not advance.");
			if (e.signal.throwIfAborted(), n = await this.store.apply(e.scope, e.handle, i) || n, t = await this.store.state(e.scope), !i.hasMore) break;
		} while (!e.signal.aborted);
		return n && await this.changed(e.handle), t;
	}
	async sync(e, t) {
		let n = await this.store.state(e.scope);
		for ((t || n.generation === void 0) && (n = await this.pull(e)); !e.signal.aborted;) {
			let t = await this.store.pending(e.handle, n.uploaded);
			if (!t.length) return;
			let r = t.filter((e) => e.submittedAt > n.erasedAt && !(n.erasedAt && e.legacy) && e.subjectId !== "0" && e.startPrice.length <= 50).map(({ id: e, subjectId: t, copyId: n, startPrice: r, submittedAt: i }) => ({
				id: e,
				subjectId: t,
				copyId: n,
				startPrice: r,
				submittedAt: i
			}));
			r.length && await this.checked(e, Kn + "/batch", "POST", {
				generation: n.generation,
				records: r
			});
			let i = t[t.length - 1].seq;
			e.signal.throwIfAborted(), await this.store.acknowledge(e.scope, n.generation, i), n.uploaded = i;
		}
	}
	erase(e, t) {
		return this.serial(async () => {
			let n = await this.link();
			if (!n || n.scope !== JSON.stringify([t, e])) throw Error("The linked Services account changed.");
			let r = await this.store.state(n.scope);
			r.generation === void 0 && (r = await this.pull(n));
			let i = await (await this.checked(n, Kn + "?generation=" + r.generation, "DELETE")).json();
			if (!Jn(i.generation) || i.generation <= r.generation || !Jn(i.erasedAt)) throw Error("Services could not confirm erasure.");
			await this.store.apply(n.scope, n.handle, {
				...i,
				records: [],
				hasMore: !1,
				cursor: 0
			}), await this.changed(n.handle);
		});
	}
}, Zn = class {
	db;
	open() {
		return this.db ??= new Promise((e, t) => {
			let n = indexedDB.open("kosmore.services", 2);
			n.onupgradeneeded = () => {
				n.result.objectStoreNames.contains("connection") || n.result.createObjectStore("connection");
				for (let e of ["cards", "listings"]) n.result.objectStoreNames.contains(e) || n.result.createObjectStore(e, { keyPath: "key" }).createIndex("fetchedAt", "fetchedAt");
				n.transaction.objectStore("cards").createIndex("search", [
					"key",
					"card.name",
					"card.id",
					"card.rarity"
				]);
			}, n.onsuccess = () => e(n.result), n.onerror = () => t(n.error);
		}).catch((e) => {
			throw this.db = void 0, e;
		});
	}
	async get(e, t) {
		let n = await this.open();
		return new Promise((r, i) => {
			let a = n.transaction(e).objectStore(e).get(t);
			a.onsuccess = () => r(a.result), a.onerror = () => i(a.error);
		});
	}
	async connection() {
		let e = await this.open();
		return new Promise((t, n) => {
			let r = e.transaction("connection").objectStore("connection").get("current");
			r.onsuccess = () => t(r.result), r.onerror = () => n(r.error);
		});
	}
	async getCards(e) {
		let t = (await this.open()).transaction("cards").objectStore("cards");
		return Promise.all(e.map((e) => new Promise((n, r) => {
			let i = t.get(e);
			i.onsuccess = () => n(i.result), i.onerror = () => r(i.error);
		})));
	}
	async searchCards(e, t, n, r) {
		let i = await this.open(), a = JSON.stringify([e]).slice(0, -1) + ",";
		return new Promise((e, o) => {
			let s = [], c = i.transaction("cards").objectStore("cards").index("search").openKeyCursor(IDBKeyRange.bound([a], [a + "￿"]));
			c.onerror = () => o(c.error), c.onsuccess = () => {
				let i = c.result;
				if (!i || r.aborted || s.length >= n) {
					e(s);
					return;
				}
				let [, a, o, l] = i.key, u = (a + " " + o + " " + l).toLowerCase();
				t.every((e) => u.includes(e)) && s.push({
					id: o,
					name: a,
					rarity: l
				}), i.continue();
			};
		});
	}
	async saveConnection(e, t = !0) {
		let n = await this.open();
		return new Promise((r, i) => {
			let a = n.transaction(["connection", "listings"], "readwrite");
			a.oncomplete = () => r(), a.onabort = () => i(a.error), a.objectStore("connection").put(e, "current"), t && a.objectStore("listings").clear();
		});
	}
	async save(e, t, n) {
		let r = await this.open();
		return n.throwIfAborted(), new Promise((i, a) => {
			let o = r.transaction(["cards", "listings"], "readwrite"), s = () => {
				try {
					o.abort();
				} catch {}
			};
			n.addEventListener("abort", s, { once: !0 }), o.oncomplete = () => {
				n.removeEventListener("abort", s), i();
			}, o.onabort = () => {
				n.removeEventListener("abort", s), a(n.reason ?? o.error);
			};
			for (let t of e) o.objectStore("cards").put(t);
			let c = o.objectStore("listings");
			for (let e of t) {
				let t = c.get(e.key);
				t.onsuccess = () => {
					(t.result?.startedAt ?? t.result?.fetchedAt ?? -1) <= (e.startedAt ?? e.fetchedAt) && c.put(e);
				};
			}
		});
	}
	async prune(e) {
		let t = await this.open();
		return new Promise((n, r) => {
			let i = t.transaction(["cards", "listings"], "readwrite");
			i.oncomplete = () => n(), i.onabort = () => r(i.error);
			for (let t of ["cards", "listings"]) {
				let n = i.objectStore(t).index("fetchedAt").openCursor(IDBKeyRange.upperBound(e));
				n.onsuccess = () => {
					let e = n.result;
					e && (e.delete(), e.continue());
				};
			}
		});
	}
}, Qn = class {
	documents = /* @__PURE__ */ new Map();
	update(e, t) {
		this.documents.delete(e), t.length && this.documents.set(e, {
			ids: t,
			until: Date.now() + 6e4
		}), this.documents.size > 32 && this.documents.delete(this.documents.keys().next().value);
	}
	clear() {
		this.documents.clear();
	}
	forDemand(e) {
		let t = new Set(e), n = /* @__PURE__ */ new Set();
		for (let [e, { ids: r, until: i }] of [...this.documents].reverse()) {
			if (i < Date.now()) {
				this.documents.delete(e);
				continue;
			}
			let a = r.findIndex((e) => t.has(e));
			if (!(a < 0)) {
				for (let e of [...r.slice(a + 1), ...r.slice(0, a).reverse()]) t.has(e) || n.add(e);
				if (n.size >= 200) break;
			}
		}
		return [...n].slice(0, 200);
	}
}, $n = class {
	pending = /* @__PURE__ */ new Set();
	seen = /* @__PURE__ */ new Set();
	requests = 0;
	sent = 0;
	filled = 0;
	used = 0;
	truncated = !1;
	record(e, t) {
		this.requests++, this.sent += e.length;
		for (let t of e) this.seen.size < 1e4 ? this.seen.add(t) : this.truncated = !0;
		for (let e of t) this.pending.add(e), this.filled++, this.pending.size > 2e3 && this.pending.delete(this.pending.values().next().value);
	}
	demand(e) {
		for (let t of e) this.pending.delete(t) && this.used++;
	}
	snapshot() {
		return {
			requests: this.requests,
			cards: this.sent,
			distinct: this.seen.size,
			truncated: this.truncated,
			filled: this.filled,
			used: this.used
		};
	}
};
function er(e) {
	return !e.interests || [...e.interests].some((e) => !e.aborted);
}
function tr(e) {
	let t = [...e], n = t.filter(([, e]) => !e.background).sort(([, e], [, t]) => Number(t.interactive) - Number(e.interactive)), r = (n[0] ?? t[0])[1].privateDemand, i = n.filter(([, e]) => e.privateDemand === r).slice(0, 100), a = i.length ? i.some(([, e]) => e.scoped) : t[0][1].scoped;
	for (let e of t) {
		if (i.length === 100) break;
		e[1].background && e[1].scoped === a && e[1].privateDemand === r && i.push(e);
	}
	return {
		selected: i,
		includeMyListings: r,
		restricted: a
	};
}
// src/services-background.ts
var nr = 864e5, rr = "kosmore.deferredCard", ir = "kosmore.pendingAccountLink", ar = 1;
function or() {
	let e = new Zn(), t = "", n, r = !0, a, o = new AbortController(), s = 0, c = /* @__PURE__ */ new Map(), l = /* @__PURE__ */ new Map(), u = !1, d, f, p, m = 0, h = 0, g = /* @__PURE__ */ new Map(), _, v = 0, y = new Qn(), b = new $n(), x = /* @__PURE__ */ new Set(), S, C = fetch(chrome.runtime.getURL("services-config.json")).then(async (e) => {
		if (!e.ok) throw Error("Could not load the packaged Services URL.");
		let t = z(await e.json());
		if (typeof t.defaultBaseUrl != "string") throw Error("Missing defaultBaseUrl in services-config.json.");
		return {
			defaultBase: Fe(t.defaultBaseUrl),
			legacyBase: typeof t.legacyBaseUrl == "string" ? Fe(t.legacyBaseUrl) : void 0
		};
	}), w = Promise.all([e.connection(), C]).then(async ([i, o]) => {
		n = o.defaultBase;
		let s = i?.base || n;
		r = i?.usesDefault ?? (s === n || s === o.legacyBase), t = r ? n : s;
		let c = !!i && i.base !== t;
		a = c ? void 0 : i?.session, i && (c || i.usesDefault === void 0) && await e.saveConnection({
			base: t,
			usesDefault: r,
			session: a
		}, c), f = (await chrome.storage.session?.get(ir))?.[ir], f && f.target !== t && await P(), c && await A();
		let l = (await chrome.storage?.session?.get(rr))?.[rr];
		l?.base === t && l?.player === a?.playerId && U(l?.id) && (S = l.id);
	}), T = Promise.resolve(), E = (e) => {
		let t = T.then(e);
		return T = t.catch(() => {}), t;
	}, D = fetch(chrome.runtime.getURL("card-cache-config.json")).then(async (e) => {
		let t = z(await e.json()), n = t.retentionDays, r = t.freshnessSeconds;
		if (typeof n != "number" || !Number.isInteger(n) || n < 1 || typeof r != "number" || !Number.isInteger(r) || r < 1 || r > n * 86400) throw Error("Invalid card cache configuration.");
		return {
			retention: n * nr,
			freshness: r * 1e3
		};
	});
	D.catch(() => {}), w.catch(() => {});
	let O = new Xn(async () => {
		await w;
		let e = a, n = t, r = o.signal;
		if (!(!e?.handle || e.blocked || e.expiresAt <= Date.now() || e.scopes && !e.scopes.includes("listings"))) return {
			scope: JSON.stringify([n, e.playerId]),
			handle: e.handle.toLowerCase(),
			signal: r,
			async request(t, i = "GET", o) {
				let s = await M(n, t, r, e.token, o, i);
				return s.status === 403 && (await s.clone().json().catch(() => ({})))?.error === "scope_missing" ? await E(async () => {
					!r.aborted && a === e && await j(n, {
						...e,
						scopes: (e.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				}) : await R(s, n, e, r), s;
			}
		};
	});
	O.install();
	let k = () => ({
		base: t,
		...a && {
			playerId: a.playerId,
			handle: a.handle ?? "Linked Kosmora account",
			expiresAt: a.expiresAt,
			blocked: a.blocked
		}
	});
	async function A(e) {
		S = e, e ? await chrome.storage?.session?.set({ [rr]: {
			id: e,
			base: t,
			player: a?.playerId
		} }).catch(() => {}) : await chrome.storage?.session?.remove(rr).catch(() => {});
	}
	async function j(n, i, s = r) {
		await P(), o.abort(), o = new AbortController();
		for (let e of c.values()) e.resolve();
		c.clear();
		for (let e of l.values()) e.abort();
		l.clear(), x.clear(), y.clear(), b = new $n(), _ = void 0, v = 0, m = 0, h = 0, g.clear(), t = n, r = s, a = i, await A(), await e.saveConnection({
			base: t,
			usesDefault: r,
			session: a
		}), await chrome.storage.local.set({ [Pe]: crypto.randomUUID() });
	}
	async function M(e, t, n, r, a, o = a === void 0 ? "GET" : "POST") {
		return i("Services requests"), fetch(e + t, {
			method: o,
			headers: {
				...r && { Authorization: `Bearer ${r}` },
				...a !== void 0 && { "Content-Type": "application/json" }
			},
			...a !== void 0 && { body: JSON.stringify(a) },
			credentials: "omit",
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([n, AbortSignal.timeout(15e3)])
		});
	}
	let N = (e) => btoa(String.fromCharCode(...e)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), ee = () => N(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
	async function P() {
		f && (await chrome.storage.session.remove(ir), f = void 0, await chrome.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [ar] }));
	}
	async function te(e) {
		await chrome.storage.session.set({ [ir]: e }), f = e;
	}
	async function ne(e, t, n) {
		let r = ee(), i = ee(), a = async (e) => N(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)))), o = t ? await a(t) : void 0, s = f;
		if (s && s.target === e && s.expiresAt > Date.now() && (!t || s.inviteHash === o)) return s;
		await P();
		let c = Date.now() + 6e5, l = await M(e, "/v1/connect/start", n, void 0, {
			redirectUri: chrome.identity.getRedirectURL("kosmore-services"),
			handoffChallenge: await a(r),
			state: i,
			...t && { inviteCode: t }
		});
		if (!l.ok) throw z(await l.json().catch(() => ({}))).error === "invite_unavailable" ? Error("This invite is unavailable. Ask the administrator for a new code.") : Error(`Services could not start account linking (HTTP ${l.status}).`);
		let u = new URL(z(await l.json()).authorizationUrl);
		if (u.origin !== "https://kosmora.io" || u.username || u.password) throw Error("Services returned an unexpected Kosmora authorization URL.");
		return {
			target: e,
			verifier: r,
			state: i,
			authorizationUrl: u.href,
			expiresAt: c,
			inviteHash: o
		};
	}
	async function re(e, r, i = !1) {
		let a = Fe(e);
		if (i && !chrome.declarativeNetRequest?.updateSessionRules) throw Error("This browser cannot receive a sign-in link in another tab.");
		if (!await chrome.permissions.contains({ origins: [Ie(a)] })) throw Error("Allow access to the Services host before connecting.");
		d?.abort();
		let s = new AbortController();
		d = s;
		let c = await E(async () => {
			s.signal.throwIfAborted(), t !== a && await j(a, void 0, a === n);
			let e = AbortSignal.any([s.signal, o.signal]), c = await ne(a, r?.trim(), e);
			if (e.throwIfAborted(), i) {
				let e = chrome.runtime.id + "\\.chromiumapp\\.org";
				await te(c), await chrome.declarativeNetRequest.updateSessionRules({
					removeRuleIds: [ar],
					addRules: [{
						id: ar,
						action: {
							type: chrome.declarativeNetRequest.RuleActionType.REDIRECT,
							redirect: { regexSubstitution: chrome.runtime.getURL("link-complete.html") + "#\\1" }
						},
						condition: {
							regexFilter: `^https://${e}/kosmore-services\\?((code|error)=[A-Za-z0-9_-]+&state=${c.state})$`,
							isUrlFilterCaseSensitive: !0,
							resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME]
						}
					}]
				});
			} else await P();
			return c;
		});
		if (i) return { url: c.authorizationUrl };
		let l = AbortSignal.any([s.signal, o.signal]);
		l.throwIfAborted();
		let u;
		try {
			u = await chrome.identity.launchWebAuthFlow({
				url: c.authorizationUrl,
				interactive: !0
			});
		} catch (e) {
			throw /couldn.t create a browser window/i.test(W(e)) ? (await E(async () => {
				l.throwIfAborted(), await te(c);
			}), Error("The browser could not open the sign-in window. Choose Copy Link to continue in another tab.")) : e;
		}
		if (!u) throw Error("Kosmora did not complete account linking.");
		return F(c, u, l);
	}
	async function ie(e) {
		let { link: n, signal: r } = await E(async () => {
			let n = f;
			if (!n || n.target !== t || n.expiresAt <= Date.now()) throw Error("This link has expired or has already been used. Return to KosMore Settings.");
			let r = new URLSearchParams(e).getAll("state");
			if (r.length !== 1 || r[0] !== n.state) throw Error("This callback does not match the link from KosMore Settings.");
			await P();
			let i = d ??= new AbortController();
			return {
				link: n,
				signal: AbortSignal.any([i.signal, o.signal])
			};
		});
		return F(n, chrome.identity.getRedirectURL("kosmore-services") + "?" + e, r);
	}
	async function F(e, t, n) {
		let { target: r, verifier: i, state: a } = e, o = chrome.identity.getRedirectURL("kosmore-services"), s = new URL(t), c = s.searchParams.get("code");
		if (s.origin + s.pathname !== o || s.hash || s.searchParams.getAll("state").length !== 1 || s.searchParams.get("state") !== a) throw Error("Kosmora returned an invalid account-linking callback.");
		let l = s.searchParams.get("error");
		if (l === "whitelist_required") throw Error("Approval required. Enter a tester invite or ask the administrator for access.");
		if (l === "invite_unavailable") throw Error("This invite is unavailable. Ask the administrator for a new code.");
		if (!c || s.searchParams.has("error") || s.searchParams.getAll("code").length !== 1) throw Error("Kosmora account linking was declined or failed.");
		let u = await M(r, "/v1/connect/exchange", n, void 0, {
			code: c,
			handoffVerifier: i
		});
		if (!u.ok) throw Error(`Services could not complete account linking (HTTP ${u.status}).`);
		let d = z(await u.json()), f = d.accessToken, p = Date.parse(String(d.expiresAtUtc));
		if (typeof f != "string" || !f || !Number.isFinite(p) || p <= Date.now()) throw Error("Services returned an invalid session.");
		let m = await M(r, "/v1/me", n, f);
		if (!m.ok) throw Error(`Services could not verify the linked account (HTTP ${m.status}).`);
		let h = z(await m.json());
		if (typeof h.id != "string" || !/^[a-f0-9]{24}$/.test(h.id)) throw Error("Services returned an invalid player identity.");
		n.throwIfAborted();
		let g = h.id;
		return E(async () => (n.throwIfAborted(), await j(r, {
			token: f,
			expiresAt: p,
			scopes: Array.isArray(d.scopes) ? d.scopes : void 0,
			playerId: g,
			handle: typeof h.handle == "string" ? h.handle : void 0
		}), O.schedule(), k()));
	}
	let I = (e, t) => JSON.stringify([e, t]), ae = (e, t, n) => JSON.stringify([
		e,
		t,
		n
	]);
	async function L(n, r) {
		let i = a, s = t, c = o.signal, { retention: l, freshness: u } = await D, d = await e.get("cards", I(s, n)), f = (r && i && !i.blocked && i.handle?.toLowerCase() === r && i.expiresAt > Date.now() ? await Promise.all(["all", n].map((t) => e.get("listings", ae(s, i.playerId, t)))) : []).filter((e) => !!e && (e.freshUntil ?? 0) > Date.now()).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0];
		c.throwIfAborted();
		let p = Date.now(), m = d ? Math.min(d.fetchedAt + u, d.freshUntil) : 0, h = f?.listings.filter((e) => e.subjectId === n && Date.parse(e.endsAt) > p);
		return !d || d.fetchedAt <= p - l || d.missing && m <= p ? {
			stale: !0,
			until: 0,
			listings: h,
			listingsAsOf: f?.startedAt ?? f?.fetchedAt,
			listingsUntil: f?.freshUntil,
			accessBlocked: i?.blocked
		} : {
			accessBlocked: i?.blocked,
			sampledAt: p,
			fetchedAt: d.fetchedAt,
			card: d.card,
			missing: d.missing,
			stale: m <= p,
			until: m,
			listings: h,
			listingsAsOf: f?.startedAt ?? f?.fetchedAt,
			listingsUntil: f?.freshUntil
		};
	}
	async function oe(e, t) {
		if (!e.length) return;
		let n = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		await Promise.allSettled(n.flatMap((n) => n.id === void 0 ? [] : [chrome.tabs.sendMessage(n.id, {
			op: "servicesValidation",
			ids: e,
			receivedAt: t
		}, { frameId: 0 })]));
	}
	async function se(e, t) {
		chrome.runtime.sendMessage({
			op: "policyObservationsChanged",
			account: "",
			ids: e
		}).catch(() => {});
		let n = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		for (let r = 0; r < e.length; r += 100) {
			let i = {
				op: "servicesCardsChanged",
				ids: e.slice(r, r + 100),
				firstFetchedAt: t
			};
			await Promise.allSettled(n.flatMap((e) => e.id === void 0 ? [] : [chrome.tabs.sendMessage(e.id, i, { frameId: 0 })]));
		}
	}
	async function R(e, t, n, r) {
		return e.status !== 401 && e.status !== 403 ? !1 : (await E(async () => {
			!r.aborted && a === n && await j(t, e.status === 403 ? {
				...n,
				blocked: !0
			} : void 0);
		}), !0);
	}
	async function ce(n) {
		let r = a, i = t, s = o.signal;
		if (!r || !n || r.handle?.toLowerCase() !== n || r.blocked || r.expiresAt <= Date.now() || r.scopes && !r.scopes.includes("listings")) return;
		let c = ae(i, r.playerId, "all"), l = await e.get("listings", c);
		if (s.throwIfAborted(), (l?.freshUntil ?? 0) > Date.now() || Math.max(v, m) > Date.now()) return;
		if (_) return _;
		let u = (async () => {
			let t = Date.now(), n = await M(i, "/v1/me/listings", s, r.token);
			if (n.status === 403 && (await n.clone().json().catch(() => ({})))?.error === "scope_missing") {
				await E(async () => {
					!s.aborted && a === r && await j(i, {
						...r,
						scopes: (r.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				});
				return;
			}
			if (await R(n, i, r, s)) return;
			if (!n.ok) {
				v = Date.now() + Hn(n.headers.get("Retry-After")), n.status === 429 && (m = v);
				return;
			}
			let o = z(await n.json()).auctions;
			if (!Array.isArray(o)) throw Error("Invalid listing snapshot.");
			let u = o.flatMap((e) => {
				let t = z(z(e).card).id;
				if (!U(t)) throw Error("Invalid listing card.");
				return ze([e], t).map((e) => ({
					...e,
					subjectId: t
				}));
			}), d = Date.now(), f = Date.parse(n.headers.get("X-KosMore-Fresh-Until") ?? "");
			await e.save([], [{
				key: c,
				startedAt: t,
				fetchedAt: d,
				freshUntil: Number.isFinite(f) ? f : d + 6e4,
				listings: u
			}], s);
			let p = new Set([...l?.listings ?? [], ...u].flatMap((e) => e.subjectId ? [e.subjectId] : []));
			p.size && JSON.stringify(l?.listings) !== JSON.stringify(u) && se([...p], {}).catch(() => {});
		})().catch((e) => {
			throw s.aborted || (v = Date.now() + 15e3), e;
		}).finally(() => {
			_ === u && (_ = void 0);
		});
		return _ = u, u;
	}
	async function le(t, n, r, a, o) {
		let s = Date.now(), c = await M(n, "/v1/cards/details", a, r.token, {
			ids: [...t].sort((e, t) => e.length - t.length || e.localeCompare(t)),
			includeMyListings: o,
			...o && { preferScopedBatch: !0 }
		});
		if (await R(c, n, r, a)) return;
		if (!c.ok) {
			m = Date.now() + Hn(c.headers.get("Retry-After")), h = c.status === 429 ? 0 : m;
			return;
		}
		let l = z(await c.json());
		if (o && l.myListingsStatus === "scope-missing" && (v = r.expiresAt), !Array.isArray(l.cards)) throw Error("Invalid Services batch.");
		a.throwIfAborted();
		let u = new Set(t), d = [], f = {}, p = [], _ = [], y = /* @__PURE__ */ new Set(), b = Date.now(), x = b + Hn(c.headers.get("Retry-After"), l.retryAfterSeconds), S = await e.getCards(t.map((e) => I(n, e))), C = new Map(t.map((e, t) => [e, S[t]]));
		for (let e of l.cards) try {
			let t = z(e), i = t.id;
			if (!U(i) || !u.delete(i)) continue;
			if (o && l.myListingsStatus === "fresh" && Array.isArray(t.myListings)) {
				let e = Date.parse(String(l.myListingsFreshUntilUtc));
				y.add(i), _.push({
					key: ae(n, r.playerId, i),
					startedAt: s,
					fetchedAt: b,
					freshUntil: Number.isFinite(e) ? e : b + 6e4,
					listings: ze(t.myListings, i).map((e) => ({
						...e,
						subjectId: i
					}))
				});
			}
			if (o && l.myListingsStatus === "unavailable" && (v = Math.max(v, x)), t.status !== "fresh" && t.status !== "stale" && t.status !== "notFound") {
				g.set(i, x);
				continue;
			}
			let a = Date.parse(String(t.fetchedAtUtc)), c = Date.parse(String(t.freshUntilUtc));
			if (!Number.isFinite(a) || !Number.isFinite(c) || c < a) throw Error("Invalid Services cache timestamps.");
			t.status === "stale" && g.set(i, x);
			let m = I(n, i), h = C.get(i);
			if (h && (h.fetchedAt > a || h.fetchedAt === a && h.freshUntil >= c)) continue;
			let S = t.status === "notFound" ? {
				key: m,
				fetchedAt: a,
				freshUntil: c,
				missing: !0
			} : {
				key: m,
				fetchedAt: a,
				freshUntil: t.status === "stale" ? Math.min(c, b) : c,
				card: Re(t.details, i)
			};
			if (h?.card && S.card) for (let e of Be) {
				let t = S.card.markets[e];
				S.card.markets[e] = en(e, h.card.markets[e], h.fetchedAt, {
					history: t,
					at: a
				});
			}
			p.push(S), h && h.missing === S.missing && JSON.stringify(h.card) === JSON.stringify(S.card) || d.push(i), h || (f[i] = a);
		} catch {
			U(e?.id) && g.set(e.id, x);
		}
		for (let e of u) g.set(e, x);
		a.throwIfAborted(), await Promise.all(_.map(async (t) => {
			let n = await e.get("listings", t.key);
			n && JSON.stringify(n.listings) === JSON.stringify(t.listings) && y.delete(JSON.parse(t.key)[2]);
		})), await e.save(p, _, a), a.throwIfAborted();
		let w = p.filter((e) => e.card && e.freshUntil > b && C.get(e.card.id)?.card && !d.includes(e.card.id));
		w.length && i("Unchanged price validations", w.length);
		let T = [.../* @__PURE__ */ new Set([...d, ...y])];
		return T.length && se(T, f).catch(() => {}), {
			affected: T,
			receivedAt: b
		};
	}
	async function ue() {
		u = !0;
		try {
			for (; c.size;) {
				for (let [e, t] of c) er(t) || (c.delete(e), t.resolve());
				if (!c.size) break;
				let { selected: e, includeMyListings: n, restricted: r } = tr(c), i, s = a, l = o.signal, u = t;
				try {
					if (l.throwIfAborted(), s && !s.blocked && s.expiresAt > Date.now() && m <= Date.now()) {
						let t = e.map(([e]) => e), a = !n && e.some(([, e]) => !e.background), o = a ? y.forDemand(t) : [], d = new Set(o);
						if (a && !r) {
							S && d.add(S);
							for (let e of x) d.add(e);
						}
						let f = [...d].filter((e) => !c.has(e) && (g.get(e) ?? 0) <= Date.now()), p = new Set(await pe([...t, ...f], u));
						l.throwIfAborted();
						let m = t.filter((e) => p.has(e) && er(c.get(e))), h = m.length;
						if (m.length && m.length < 100) {
							let n = new Set(y.forDemand(t));
							for (let t of f) if (!(!p.has(t) || c.has(t) || !n.has(t) && (r || !x.has(t) && t !== S)) && (x.delete(t), fe(t, !1, { background: !0 }), e.push([t, c.get(t)]), m.push(t), m.length === 100)) break;
						}
						S && (m.includes(S) || !p.has(S) && f.includes(S)) && await A(), l.throwIfAborted(), m.length && (b.record(m, m.slice(h)), i = await le(m, u, s, l, n || m.every((e) => c.get(e)?.privateDemand)));
					}
				} catch {
					l.aborted || (h = m = Date.now() + 15e3);
				} finally {
					for (let [t, n] of e) c.get(t) === n && c.delete(t), n.resolve();
					l.aborted || oe(e.map(([e]) => e).filter((e) => !i?.affected.includes(e)), i?.receivedAt ?? Date.now()).catch(() => {});
				}
			}
		} finally {
			u = !1;
		}
	}
	function de(e, t, n = {}) {
		if (!(!a || a.blocked || a.expiresAt <= Date.now() || m > Date.now() || (g.get(e) ?? 0) > Date.now())) return x.delete(e), fe(e, t, n);
	}
	function fe(e, t, { interactive: n = !1, background: r = !1, scoped: i = !1, interest: a } = {}) {
		let o = c.get(e);
		if (o) return o.interactive ||= n, o.privateDemand ||= t, o.background &&= r, o.scoped ||= i, a ? o.interests?.add(a) : o.interests = void 0, o.promise;
		let s, l = new Promise((e) => {
			s = e;
		});
		return c.set(e, {
			promise: l,
			resolve: s,
			interactive: n,
			privateDemand: t,
			background: r,
			scoped: i,
			interests: a && /* @__PURE__ */ new Set([a])
		}), !u && p === void 0 && (p = setTimeout(() => {
			p = void 0, ue().catch(() => {});
		}, 35)), l;
	}
	async function pe(t, n) {
		let { freshness: r } = await D, i = await e.getCards(t.map((e) => I(n, e))), a = Date.now();
		return t.filter((e, t) => {
			let n = i[t];
			return !n || Math.min(n.freshUntil, n.fetchedAt + r) <= a;
		});
	}
	async function me(n, r, i, l = !1, u = !1, d = !1, f = !1, p = !1, _ = !1) {
		if (a && a.expiresAt <= Date.now() && await E(async () => {
			a && a.expiresAt <= Date.now() && await j(t);
		}), !t) return {};
		let y = o.signal;
		if (i || d) {
			if (!a || a.blocked || d && m > Date.now()) return {};
			let e = await pe([...new Set(n)], t);
			if (y.throwIfAborted(), d) return await Promise.all(e.map((e) => de(e, !1, { background: !0 }))), {};
			for (let t of e) c.has(t) || (x.add(t), x.size > 500 && x.delete(x.values().next().value));
			return !S && x.size && await A(x.values().next().value), {};
		}
		let { retention: C } = await D, w = Date.now();
		if (w - s >= 36e5) {
			s = w;
			for (let [e, t] of g) t <= w && g.delete(e);
			e.prune(w - C).catch(() => {});
		}
		let T = {}, O = [...new Set(n)];
		l || b.demand(O);
		let k = u && r !== void 0 && a?.handle?.toLowerCase() === r && !a.blocked && (!a.scopes || a.scopes.includes("listings"));
		if (p) {
			let e = await Promise.all(O.map((e) => L(e, r)));
			y.throwIfAborted();
			let t = O.filter((t, n) => (T[t] = e[n], e[n].stale)), n = !!k && v <= Date.now() && t.some((e) => T[e].listings === void 0);
			await Promise.all(t.map((e) => de(e, n, { scoped: !0 }))), y.throwIfAborted(), await Promise.all(t.map(async (e) => {
				T[e] = await L(e, r);
			}));
		}
		return await Promise.all(O.map(async (e) => {
			let t = T[e] ?? await L(e, r);
			y.throwIfAborted();
			let n = k && t.listings === void 0;
			if (t.stale && !l && !p) {
				let i = de(e, n && v <= Date.now(), {
					interactive: _,
					scoped: f
				});
				(n || !t.card) && (await i, y.throwIfAborted(), t = await L(e, r));
			}
			if (n && !t.missing && t.listings === void 0) {
				try {
					await ce(r);
				} catch (e) {
					if (!t.card || y.aborted) throw e;
				}
				y.throwIfAborted(), t = await L(e, r);
			}
			let i = Math.max(m, g.get(e) ?? 0);
			t.sampledAt ??= Date.now(), t.status = t.stale ? c.has(e) ? "pending" : h > t.sampledAt ? "failed" : i > t.sampledAt ? "deferred" : "failed" : "fresh", i > t.sampledAt && (t.retryAt = i), T[e] = t;
		})), (await wn(O).catch(() => [])).forEach((e, t) => {
			e.length && (T[O[t]].samples = e);
		}), y.throwIfAborted(), T;
	}
	return chrome.runtime.onMessage.addListener((i, s, c) => {
		if (s.id !== chrome.runtime.id || !i || typeof i.requestId != "string") return !1;
		let u = s.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), f = s.frameId === 0 && s.tab && s.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("link-complete.html"), p = s.tab && s.frameId === 0 && s.url?.startsWith("https://kosmora.io/");
		return !(u && [
			"servicesBatchUsage",
			"servicesStatus",
			"servicesRetry",
			"servicesSave",
			"servicesConnect",
			"servicesCopyLink",
			"servicesDisconnect",
			"servicesEraseHistory"
		].includes(i.op)) && !(f && i.op === "servicesFinishLink") && !(p && [
			"servicesNearby",
			"servicesRead",
			"servicesObserve",
			"servicesPrefetch",
			"servicesPeek",
			"servicesCollectionVisible",
			"servicesCollectionAhead"
		].includes(i.op)) ? !1 : (w.then(async () => {
			switch (i.op) {
				case "servicesBatchUsage": return i.reset && (b = new $n()), b.snapshot();
				case "servicesStatus": return a && a.expiresAt <= Date.now() && await E(async () => {
					a && a.expiresAt <= Date.now() && await j(t);
				}), k();
				case "servicesRetry": return E(async () => {
					let e = a;
					if (!e?.blocked) return k();
					let n = await M(t, "/v1/me", o.signal, e.token);
					if (n.status === 401) await j(t);
					else if (n.ok) await j(t, {
						...e,
						blocked: !1
					});
					else if (n.status !== 403) throw Error("Services is temporarily unavailable.");
					return k();
				});
				case "servicesSave": {
					if (typeof i.base != "string") throw Error("Invalid Services URL.");
					let o = i.base ? Fe(i.base) : n;
					return o !== t && d?.abort(), E(async () => {
						let i = o === n;
						return o === t ? r !== i && (await e.saveConnection({
							base: t,
							session: a,
							usesDefault: i
						}, !1), r = i) : await j(o, void 0, i), k();
					});
				}
				case "servicesFinishLink":
					if (typeof i.query != "string" || i.query.length > 1024) throw Error("Invalid account-linking callback.");
					return ie(i.query);
				case "servicesConnect":
				case "servicesCopyLink":
					if (typeof i.base != "string") throw Error("Invalid Services URL.");
					return re(i.base, typeof i.inviteCode == "string" ? i.inviteCode : void 0, i.op === "servicesCopyLink");
				case "servicesEraseHistory":
					if (typeof i.playerId != "string" || typeof i.base != "string") throw Error("Confirm the linked account.");
					return await O.erase(i.playerId, i.base), k();
				case "servicesDisconnect": return d?.abort(), E(async () => {
					let e = a, n = t;
					if (await j(n), e && e.expiresAt > Date.now()) {
						let t = await M(n, "/v1/disconnect", o.signal, e.token, {});
						if (!t.ok && t.status !== 401) throw Error("Disconnected locally. Services could not revoke the previous session.");
					}
					return k();
				});
				case "servicesNearby":
					if (!Array.isArray(i.ids) || i.ids.length > 200 || !i.ids.every(U)) throw Error("Invalid nearby card candidates.");
					return y.update(s.documentId ?? String(s.tab?.id), i.ids), [];
				case "servicesCollectionAhead": {
					if (!Array.isArray(i.ids) || i.ids.length > 100 || !i.ids.every(U)) throw Error("Invalid collection card request.");
					let e = new Set(i.ids), t = s.documentId ?? String(s.tab?.id);
					if (l.get(t)?.abort(), l.delete(t), !e.size) return [];
					let n = new AbortController();
					l.set(t, n);
					try {
						await Promise.all([...e].map((e) => de(e, !1, {
							scoped: !0,
							background: !0,
							interest: n.signal
						})));
					} finally {
						l.get(t) === n && l.delete(t);
					}
					return [];
				}
				case "servicesCollectionVisible": {
					if (!Array.isArray(i.ids) || i.ids.length > 100 || !i.ids.every(U)) throw Error("Invalid collection card request.");
					let e = [...new Set(i.ids)], n = o.signal;
					b.demand(e);
					let r = new Set(await pe(e, t));
					n.throwIfAborted();
					for (let e of r) de(e, !1, { scoped: !0 });
					return e.filter((e) => !r.has(e));
				}
				default:
					if (!Array.isArray(i.ids) || i.ids.length > 500 || !i.ids.every(U)) throw Error("Invalid card request.");
					return me(i.ids, typeof i.account == "string" && /^[a-z0-9_]{1,24}$/.test(i.account) ? i.account : void 0, i.op === "servicesObserve", i.op === "servicesPeek", i.op === "servicesRead" && i.includeMyListings === !0, i.op === "servicesPrefetch", i.collection === !0, i.op === "servicesRead" && i.waitForRefresh === !0, i.op === "servicesRead" && i.interactive === !0);
			}
		}).then((e) => c({
			requestId: i.requestId,
			ok: !0,
			data: e
		}), (e) => c({
			requestId: i.requestId,
			ok: !1,
			error: W(e)
		})), !0);
	}), O;
}
// src/shared/policy-inputs.ts
function sr(e, t, n) {
	let r = (...e) => e.some((e) => t.has("Card." + e)), i = !e.rarity && (n || r("Rarity", "DiscountPrice") || [...t].some((e) => /^Card\.Is(Common|Uncommon|Rare|Epic|Legendary|Mythic)$/.test(e))), a = r("DiscountPrice", "IsEligibleForDiscount"), o = r(...sn, "CopyId") || a || e.numberOne === void 0 && (n || r("IsNumberOne", "LastSale", "LastSaleDate")), s = r("LastSale", "LastSaleDate", "Median", "HighSale", "LowSale", "SaleCount");
	return {
		market: i || s || r("Families", "HasFamilies", "FamilyIds", "QuestIds", "IsQuest", ...ln),
		sales: s,
		discount: a,
		copy: o,
		native: o || i || !e.variant || r(...cn, "Families", "HasFamilies", "FamilyIds", "IsQuest"),
		listings: a || r("LowestListed", "LowestListingBids"),
		latest: r("MyLastListing", "HasMyLastListing")
	};
}
var cr = {
	defaultBaseUrl: "https://kosmore-api.syksystem.com",
	legacyBaseUrl: "https://kosmore-api.syksystem.com"
}, lr = {
	retentionDays: 30,
	freshnessSeconds: 300
}, ur = new Zn(), dr = new Gn();
async function fr(e, t, n, r, i) {
	let a = await ur.connection(), o = a?.base ?? cr.defaultBaseUrl, s = a?.session, c = s && !s.blocked && s.handle?.toLowerCase() === n && s.expiresAt > Date.now() ? s.playerId : void 0, l = c && JSON.stringify([o, c]), u = new Zt(chrome.storage.local, chrome.storage.session), d = e.map((e) => sr(e, t, i)), f = [...new Set(e.flatMap((e, t) => d[t].market ? [e.subjectId] : []))], p = o && f.length ? await ur.getCards(f.map((e) => JSON.stringify([o, e]))) : [], m = new Map(f.map((e, t) => [e, p[t]])), h = n ? [...new Set(e.flatMap((e, t) => d[t].copy && !e.copyId ? e.openingIds ?? [] : []))] : [], g = new Map(await Promise.all(h.map(async (e) => [e, await Dn(n, e)]))), _ = c && d.some((e) => e.listings) ? await ur.get("listings", JSON.stringify([
		o,
		c,
		"all"
	])) : void 0, v = n && d.some((e) => e.listings) ? it(n) : void 0, y = v ? (await chrome.storage.local.get(v))[v] : void 0, b = /* @__PURE__ */ new Map(), x = /* @__PURE__ */ new Map();
	function S(e, t) {
		let r = e + ":" + t, i = b.get(r) ?? En(n, e, t);
		return b.set(r, i), i;
	}
	let C = await Promise.all(e.map(async (e, i) => {
		let a = e.subjectId, s = d[i], f = m.get(a), p = !e.copyId && s.copy && e.openingIds ? dn(e, e.openingIds.map((e) => g.get(e))) : void 0, h;
		if (n && s.copy && !e.copyId && e.albumId) {
			let t = x.get(e.albumId) ?? An(n, e.albumId);
			x.set(e.albumId, t), h = jn(await t, e);
		}
		let v = e.copyId ?? p?.card.instanceId ?? h?.copyId, [b, C, w, T, E, D, O] = await Promise.all([
			n && s.native ? S(a, "details") : void 0,
			n && s.native && (v || !e.rarity && e.variant) ? S(a, v?.toLowerCase() ?? "group:" + G(e.variant)) : void 0,
			n && s.latest ? dr.latest(n, l, a) : void 0,
			n && s.discount && v ? u.tracked(n, a) : void 0,
			t.has("Card.LastSale") || t.has("Card.LastSaleDate") ? Sn(a) : void 0,
			s.listings && c ? ur.get("listings", JSON.stringify([
				o,
				c,
				a
			])) : void 0,
			n && (s.copy || t.has("Card.OwnedCopyCount")) ? S(a, "ownership") : void 0
		]), k = (D?.startedAt ?? D?.fetchedAt ?? -1) >= (_?.startedAt ?? _?.fetchedAt ?? -1) ? D : _, A = Date.now(), j = k?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > A), M = Ln(b, O);
		if (M && O?.source === "fusion" && O.at > b.at) {
			let e = O.ownership?.ids;
			M = {
				...M,
				copiesKnown: !1,
				copies: M.copies.filter((t) => e ? e.includes(t.id.toLowerCase()) : !(C?.removed && t.id.toLowerCase() === v?.toLowerCase()))
			};
		}
		let N = y?.copies[a], ee = M && M.copiesKnown !== !1 && (!N || b.at >= N.at) ? {
			at: b.at,
			auctionIds: M.copies.flatMap((e) => e.auctionId ? [e.auctionId] : [])
		} : N, P = ee && ct(ee), te = k?.startedAt ?? k?.fetchedAt ?? 0, ne = P && P.at > te ? P : j && {
			at: te,
			count: j.length
		}, re = s.discount && (lt(y?.changes ?? {}, a, ne, A, P) ?? (ne && ne.count > 0)), ie = {}, F = M?.copies.find((e) => e.id.toLowerCase() === v?.toLowerCase());
		function I(e, t, n) {
			let r = e === "numberOne" && F?.numberOne === void 0 ? "serial" : e, i = t === void 0 ? -1 : b.nativeTimes?.[F?.id + ":" + r] ?? b.at, a = t;
			n !== void 0 && p && p.at > i && (a = n, i = p.at), (v || e === "rarity") && C?.target?.[e] !== void 0 && (C.fieldTimes?.[e] ?? C.at) > i && (a = C.target[e], i = C.fieldTimes?.[e] ?? C.at), e === "rarity" && f?.card && f.fetchedAt > i ? ie.rarity = f.card.rarity : a !== void 0 && (ie[e] = a);
		}
		I("serial", F?.serial, p?.card.serial), I("numberOne", F?.numberOne ?? (F?.serial === void 0 ? void 0 : F.serial === 1), p?.card.serial === void 0 ? void 0 : p.card.serial === 1), I("variant", F?.finishKnown === !1 ? void 0 : F?.variant, p?.card.variant), I("rarity", b?.native?.rarity, p?.card.rarity);
		let ae = e.variant ?? ie.variant, L = ae && G(ae), oe = L && f?.card?.markets[L], se = f && Math.min(f.freshUntil, f.fetchedAt + lr.freshnessSeconds * 1e3), R = [_, D].filter((e) => e && (e.freshUntil ?? 0) > A).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0], ce = R?.startedAt ?? R?.fetchedAt ?? 0, le = R && Object.values(y?.changes ?? {}).some((e) => e.subjectId === a && e.finish === L && (e.canceled ?? 0) > ce && (e.listed ?? 0) <= ce), ue = s.sales && L ? await Tn(a, L) : void 0;
		return {
			ownedStacks: vn(O, b),
			copyId: v,
			observedCopy: ie,
			native: M,
			observedSales: E,
			asOf: A,
			history: L ? en(L, oe, f?.fetchedAt, ue) : void 0,
			view: {
				card: f?.card && b?.native?.families && (b.nativeTimes?.families ?? b.at) > f.fetchedAt ? {
					...f.card,
					families: b.native.families
				} : f?.card,
				listings: le ? void 0 : R?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > A),
				stale: (se ?? 0) <= A,
				until: se ?? 0,
				listingsUntil: R?.freshUntil
			},
			myLast: w?.startPrice,
			discountKnown: s.discount && !!v && re !== void 0,
			discountBase: re === !1 && T ? un(T.listings, r) : void 0
		};
	}));
	if (c && d.some((e) => e.latest || e.listings)) {
		let e = await ur.connection();
		if (e?.base !== o || e.session?.token !== s?.token || e.session?.blocked || e.session?.playerId !== c || (e.session?.expiresAt ?? 0) <= Date.now()) throw Error("The KosMore Services account changed.");
	}
	return C;
}
function pr() {
	chrome.runtime.onMessage.addListener((e, t, n) => e?.op !== "policySnapshots" || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") || !Array.isArray(e.targets) || e.targets.length > 100 || !e.targets.every((e) => e && U(e.subjectId)) || !Array.isArray(e.fields) || !e.fields.every((e) => typeof e == "string") || e.account !== void 0 && !/^[a-z0-9_]{1,24}$/.test(e.account) ? !1 : (fr(e.targets, new Set(e.fields), e.account, e.threshold, e.minimums).then(n, () => n(null)), !0));
}
// src/shared/release.ts
var mr = "kosmore.githubRelease", hr = 18e5;
function gr(e) {
	return typeof e == "string" && /^v?(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(e) && e.replace(/^v/, "").split(".").every((e) => Number(e) <= 65535);
}
function _r(e) {
	return Math.max(e.attemptedAt === void 0 ? 0 : e.attemptedAt + hr, e.retryAt ?? 0);
}
// src/release-check.ts
var vr = "https://api.github.com/repos/SYKRyan/kosmore/releases/latest";
function yr(e) {
	if (e.status !== 403 && e.status !== 429) return;
	let t = e.headers.get("retry-after"), n = Number(e.headers.get("x-ratelimit-reset")) * 1e3, r = t && /^\d+$/.test(t) ? Date.now() + Number(t) * 1e3 : Date.parse(t ?? ""), i = Math.max(Number.isFinite(r) ? r : 0, Number.isFinite(n) ? n : 0);
	return i > Date.now() ? i : void 0;
}
var br = class {
	pending;
	async check(e) {
		if (this.pending) return this.pending;
		let t = (await chrome.storage.local.get("kosmore.githubRelease"))["kosmore.githubRelease"] ?? {};
		if (this.pending) return this.pending;
		let n = Date.now();
		return n < (t.retryAt ?? 0) || !e && n < _r(t) ? t : (this.pending = this.fetchRelease(t, n).finally(() => {
			this.pending = void 0;
		}), this.pending);
	}
	async fetchRelease(e, t) {
		let n = {
			...e,
			attemptedAt: t
		};
		delete n.retryAt, await chrome.storage.local.set({ [mr]: n });
		try {
			let e = await fetch(vr, {
				headers: { Accept: "application/vnd.github+json" },
				credentials: "omit",
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(1e4)
			});
			if (!e.ok) {
				let t = yr(e);
				throw t && (n.retryAt = t), Error("Release request failed");
			}
			let t = await e.json();
			if (t?.draft !== !1 || t.prerelease !== !1 || !gr(t.tag_name)) throw Error("Invalid release");
			n.tag = t.tag_name, n.checkedAt = Date.now(), delete n.failed;
		} catch {
			n.failed = !0;
		}
		return await chrome.storage.local.set({ [mr]: n }), n;
	}
}, xr = "kosmore.tooltipWindow.session", Sr = "kosmore.tooltipWindow.size", Cr = "kosmore.tooltipWindow.scale", wr = "tooltip.html";
// src/tooltip-window-background.ts
function Tr() {
	let e = Promise.resolve();
	function t(t) {
		let n = e.then(t);
		return e = n.then(() => {}, () => {}), n;
	}
	async function n() {
		return (await chrome.storage.session.get(xr))[xr];
	}
	async function r(e) {
		let t = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		for (let n of t) n.id !== void 0 && chrome.tabs.sendMessage(n.id, {
			op: "tooltipWindowMode",
			active: e
		}, { frameId: 0 }).catch(() => {});
	}
	async function i() {
		await chrome.storage.session.remove(xr), await r(!1);
	}
	function a(e, t) {
		let n = {
			op: t,
			instance: e.instance
		};
		return e.settingsPage ? chrome.runtime.sendMessage(n) : chrome.tabs.sendMessage(e.tabId, n, { documentId: e.documentId });
	}
	async function o(e) {
		e.mode === "pictureInPicture" ? await a(e.owner, "tooltipPipClose").catch(() => {}) : await chrome.windows.remove(e.windowId).catch(() => {});
	}
	async function s(e) {
		if (e?.mode !== "pictureInPicture" || await a(e.owner, "tooltipPipStatus").catch(() => !1)) return e;
		await i();
	}
	chrome.tabs.onRemoved.addListener((e) => {
		t(async () => {
			let t = await n();
			t?.mode === "pictureInPicture" && t.owner.tabId === e && await i();
		});
	}), chrome.tabs.onUpdated.addListener((e, r) => {
		r.status === "complete" && t(async () => {
			let t = await n();
			t?.mode === "pictureInPicture" && t.owner.tabId === e && await s(t);
		});
	}), chrome.storage.local.onChanged.addListener((e) => {
		if (!e["kosmore.settings"]) return;
		let r = Bt(e[X].newValue), a = Bt(e[X].oldValue);
		(r.enablePopOuts !== a.enablePopOuts || r.popOutMode !== a.popOutMode) && t(async () => {
			let e = await n();
			!e || r.enablePopOuts && r.popOutMode === (e.mode ?? "window") || (await o(e), await i());
		});
	});
	async function c(e, t, n = !1) {
		if (t.state !== "normal" && t.state !== "maximized") return;
		let r = t.state === "maximized", i = r ? e.outerSize : t;
		if (!i?.width || !i.height) return;
		let { width: a, height: o } = i;
		(n || a !== e.outerSize?.width || o !== e.outerSize.height || r !== !!e.maximized) && (e.outerSize = {
			width: a,
			height: o
		}, e.maximized = r, await chrome.storage.local.set({ [Sr]: {
			width: a,
			height: o,
			resized: !0,
			...r && { maximized: r }
		} }), await chrome.storage.session.set({ [xr]: e }));
	}
	chrome.windows.onRemoved.addListener((e) => {
		t(async () => {
			let t = await n();
			t && t.mode !== "pictureInPicture" && t.windowId === e && await i();
		});
	}), chrome.windows.onBoundsChanged.addListener((e) => {
		e.type === "popup" && t(async () => {
			let t = await n();
			t && t.mode !== "pictureInPicture" && t.windowId === e.id && !t.firstContentSize && await c(t, await chrome.windows.get(t.windowId).catch(() => e));
		});
	}), chrome.runtime.onMessage.addListener((e, a, l) => {
		if (a.id !== chrome.runtime.id || a.frameId !== 0 || !a.tab) return;
		let u = a.url?.startsWith("https://kosmora.io/"), d = a.url?.split("#")[0] === chrome.runtime.getURL("options.html"), f = a.url === chrome.runtime.getURL(wr);
		if (u && [
			"tooltipWindowStatus",
			"tooltipWindowOpen",
			"tooltipWindowSelect",
			"tooltipPipClosed"
		].includes(e?.op) || d && ["tooltipWindowOpen", "tooltipPipClosed"].includes(e?.op) || f && (e?.op === "tooltipWindowFrame" || e?.op === "tooltipWindowRemember")) return t(async () => {
			let t = await n();
			if (e.op === "tooltipPipClosed") {
				t?.mode === "pictureInPicture" && t.owner.instance === e.instance && t.owner.documentId === a.documentId && await i();
				return;
			}
			if (e.op === "tooltipWindowStatus") return !!await s(t);
			if (f) {
				if (!t || t.mode === "pictureInPicture" || t.windowId !== a.tab.windowId) return;
				if (!t.firstContentSize) {
					await c(t, await chrome.windows.get(t.windowId));
					return;
				}
				let [e, n] = await Promise.all([chrome.windows.get(t.windowId), chrome.tabs.get(a.tab.id)]), r = e.width && n.width ? Math.max(0, e.width - n.width) : 0, i = e.height && n.height ? Math.max(0, e.height - n.height) : 0, o = e.state === "normal" && e.width === t.outerSize?.width && e.height === t.outerSize?.height ? await chrome.windows.update(t.windowId, {
					width: t.firstContentSize.width + r,
					height: t.firstContentSize.height + i
				}) : e;
				delete t.firstContentSize, await c(t, o, !0);
				return;
			}
			let l = a.tab.id, u = a.documentId, p = d ? void 0 : {
				tabId: l,
				documentId: u,
				token: e.token
			};
			if (!u || p && typeof p.token != "string") throw Error("Card selection is unavailable.");
			if (t && d) {
				if (!e.instance && t.mode !== "pictureInPicture") return await chrome.windows.update(t.windowId, { focused: !0 }), !0;
				await o(t), await i(), t = void 0;
			}
			let m = !t;
			if (t) {
				if (e.instance) return !1;
				t.source = p;
			} else {
				if (e.op !== "tooltipWindowOpen") return !1;
				let n = await chrome.storage.local.get([
					X,
					Sr,
					Cr
				]), r = Bt(n[X]);
				if (!d && (!r.enablePopOuts || r.popOutMode === "pictureInPicture" != (typeof e.instance == "string"))) throw Error("Pop-out settings have changed. Open the tooltip again.");
				let i = n[Sr], a = i?.resized === !0 && Number.isInteger(i.width) && i.width > 0 && Number.isInteger(i.height) && i.height > 0, o = a ? i : {
					width: Math.max(1, Math.round(e.width)),
					height: Math.max(1, Math.round(e.height))
				}, c = n[Cr], f = typeof c == "number" && Number.isInteger(c) && c >= 20 && c <= 200 ? c : e.scale;
				if (typeof e.instance == "string") {
					if (t = {
						mode: "pictureInPicture",
						source: p,
						scale: f,
						owner: {
							tabId: l,
							documentId: u,
							...d && { settingsPage: !0 },
							instance: e.instance
						}
					}, !await s(t)) return !1;
				} else {
					let e = await chrome.windows.create({
						type: "popup",
						state: "normal",
						url: chrome.runtime.getURL(wr),
						width: o.width,
						height: o.height
					});
					if (e?.id === void 0) throw Error("Browser did not create a window.");
					t = {
						windowId: e.id,
						source: p,
						scale: f,
						outerSize: {
							width: e.width,
							height: e.height
						},
						...!a && { firstContentSize: o }
					}, a && i.maximized && (await chrome.windows.update(e.id, { state: "maximized" }), t.maximized = !0);
				}
			}
			try {
				m && await chrome.storage.local.set({ [Cr]: t.scale }), await chrome.storage.session.set({ [xr]: t });
			} catch (e) {
				throw m && t.mode !== "pictureInPicture" && await chrome.windows.remove(t.windowId).catch(() => {}), e;
			}
			return m && await r(!0), !0;
		}).then((e) => l({ value: e }), (e) => l({ error: W(e) })), !0;
	});
}
a(), f(), Tr();
var Er = new br();
Vn(), pr(), Qt(or()), chrome.runtime.onInstalled.addListener(() => {
	Ut(async () => {
		let e = (await chrome.storage.local.get(X))[X];
		if (e !== void 0 && (!e || typeof e != "object" || !("schemaVersion" in e) || e.schemaVersion !== 1)) return;
		let t = e, { salesPricingPolicies: n, hasHadPricingPolicy: r, highlightPolicies: i, hasHadHighlightPolicy: a, salesPricingFunctions: o } = Vt(t);
		(t?.hasHadHighlightPolicy !== a || JSON.stringify(t.highlightPolicies) !== JSON.stringify(i) || JSON.stringify(t.salesPricingFunctions ?? []) !== JSON.stringify(o) || t?.hasHadPricingPolicy !== r || JSON.stringify(t?.salesPricingPolicies) !== JSON.stringify(n)) && await chrome.storage.local.set({ [X]: {
			schemaVersion: 1,
			...t,
			salesPricingPolicies: n,
			hasHadPricingPolicy: r,
			highlightPolicies: i,
			hasHadHighlightPolicy: a,
			salesPricingFunctions: o
		} });
	});
});
var Dr = Promise.resolve();
chrome.runtime.onMessage.addListener((e, t, n) => !["collectionViewChange", "tradeNotesPin"].includes(e?.op) || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.tab || !t.url?.startsWith("https://kosmora.io/") ? !1 : (Ut(async () => {
	let t = await Ht();
	if (e.op === "collectionViewChange") Te(t, e.change);
	else if (typeof e.pinned == "boolean") t.tradeNotesPinned = e.pinned;
	else throw Error("Invalid pin setting.");
	await Wt(t);
}).then(() => n({ ok: !0 }), (e) => n({
	ok: !1,
	error: W(e)
})), !0)), chrome.tabs.onZoomChange.addListener(({ tabId: e, newZoomFactor: t }) => {
	chrome.tabs.sendMessage(e, {
		op: "browserZoomChanged",
		zoom: t
	}).catch(() => {});
}), chrome.tabs.onRemoved.addListener((e) => {
	Dr = Dr.then(() => chrome.storage.session.remove([`${O}${e}`, `${A}${e}`])).catch(() => {});
}), chrome.action.onClicked.addListener(() => {
	chrome.runtime.openOptionsPage();
}), chrome.runtime.onMessage.addListener((e, t, n) => {
	if (t.id !== chrome.runtime.id || !dt(e)) return !1;
	let r = t.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), i = !!t.tab && t.url?.startsWith("https://kosmora.io/");
	if (e.op === "setTooltipScale" && i && t.frameId === 0) return Ut(async () => {
		let t = await Ht();
		if (e.view) {
			let { account: n, id: r } = e.view, i = t.collectionViews[n]?.views.find((e) => e.id === r);
			if (!t.collectionViewsEnabled || !i?.enabled || !i.tooltip?.enabled) throw Error("This collection view no longer uses custom tooltip settings.");
			i.tooltip.settings.tooltipUiScale = e.percent;
		} else t.tooltipUiScale = e.percent;
		await Wt(t);
	}).then(() => n({
		requestId: e.requestId,
		ok: !0
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0;
	if (e.op === "checkRelease") return !r && !(i && t.frameId === 0) ? !1 : (Er.check(r).then((t) => n({
		requestId: e.requestId,
		ok: !0,
		data: t
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0);
	if (e.op === "browserZoom" && i && t.tab?.id !== void 0) return chrome.tabs.getZoom(t.tab.id).then((t) => n({
		requestId: e.requestId,
		ok: !0,
		data: t
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0;
	if ((e.op === "popupState" || e.op === "popupActive" || e.op === "popupLayout" || e.op === "friendPopupState" || e.op === "friendPopupLayout") && (i || t.url === chrome.runtime.getURL("tooltip.html") && (e.op === "friendPopupState" || e.op === "friendPopupLayout")) && t.tab?.id !== void 0 && t.frameId === 0) {
		let r = e.op === "friendPopupState" || e.op === "friendPopupLayout", i = `${r ? A : O}${t.tab.id}`, a = Dr.then(async () => {
			let t = (await chrome.storage.session.get(i))[i], n = M(t), a = t && typeof t == "object" && "pinned" in t && typeof t.pinned == "boolean";
			if (!r && !a) {
				let e = M((await chrome.storage.local.get(k))[k]);
				n = {
					...n,
					pinned: e.pinned,
					position: e.position
				}, await chrome.storage.session.set({ [i]: n });
			}
			if (e.op === "popupState" || e.op === "friendPopupState") return n;
			if (e.op === "popupActive") return await chrome.storage.local.set({ [k]: {
				pinned: n.pinned,
				position: n.position
			} }), n;
			let o = e.change, s = e.op === "popupLayout" ? e.view : void 0;
			return o.tab !== void 0 && (n.tab = o.tab), o.pinned !== void 0 && (n.pinned = o.pinned), o.position && !s && (n.position = j(o.position)), await chrome.storage.session.set({ [i]: n }), !r && (o.pinned !== void 0 || o.position && !s) && await chrome.storage.local.set({ [k]: {
				pinned: n.pinned,
				position: n.position
			} }), (o.position || o.width !== void 0 || o.height !== void 0) && await Ut(async () => {
				let e = await Ht();
				if (s) {
					let t = e.collectionViews[s.account]?.views.find((e) => e.id === s.id);
					if (e.collectionViewsEnabled && t?.enabled && t.tooltip?.enabled) {
						let n = t.tooltip.settings;
						o.position && (n.popupPosition = j(o.position)), o.width !== void 0 && (n.popupWidth = Math.round(o.width)), o.height !== void 0 && (n.popupHeight = Math.round(o.height)), await Wt(e);
					}
				} else o.position && (e[r ? "friendTooltipPosition" : "popupPosition"] = j(o.position)), o.width !== void 0 && (e[r ? "friendTooltipWidth" : "popupWidth"] = Math.round(o.width)), o.height !== void 0 && (e[r ? "friendTooltipHeight" : "popupHeight"] = Math.round(o.height)), await Wt(e);
			}), n;
		});
		return Dr = a.then(() => {}, () => {}), a.then((t) => n({
			requestId: e.requestId,
			ok: !0,
			data: t
		}), (t) => n({
			requestId: e.requestId,
			ok: !1,
			error: W(t)
		})), !0;
	}
	return e.op === "openOptions" && i ? ((e.section ? chrome.tabs.create({ url: chrome.runtime.getURL("options.html#stat-boxes") }) : chrome.runtime.openOptionsPage()).then(() => n({
		requestId: e.requestId,
		ok: !0,
		data: null
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0) : r ? ((async () => {
		if (e.op === "sessions") {
			let t = await chrome.tabs.query({ url: "https://kosmora.io/*" });
			for (let n of t.sort((e, t) => Number(t.active) - Number(e.active))) {
				if (n.id === void 0 || n.discarded) continue;
				let t = await chrome.tabs.sendMessage(n.id, {
					requestId: e.requestId,
					op: "session"
				}, { frameId: 0 }).catch(() => void 0);
				if (t?.ok && t.requestId === e.requestId && (!e.accountKey || t.data.key === e.accountKey)) return [{
					tabId: n.id,
					account: t.data
				}];
			}
			return [];
		}
		if (e.op === "albums" || e.op === "families") {
			if (!(await chrome.tabs.get(e.tabId)).url?.startsWith("https://kosmora.io/")) throw Error("Choose a Kosmora tab.");
			let t = await chrome.tabs.sendMessage(e.tabId, {
				requestId: e.requestId,
				op: e.op === "families" ? "listFamilies" : "listAlbums",
				accountKey: e.accountKey
			});
			if (!t?.ok || t.requestId !== e.requestId) throw Error(t && !t.ok ? t.error : "The game tab is unavailable.");
			return t.data;
		}
		throw Error("Unsupported request.");
	})().then((t) => n({
		requestId: e.requestId,
		ok: !0,
		data: t
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0) : !1;
});

//# sourceMappingURL=background-2.5.6.js.map