// src/shared/types.ts
var e = [
	"plain",
	"veil",
	"fullart"
], t = {
	plain: "Standard",
	veil: "Shiny",
	fullart: "Full art"
}, n = [
	"plain",
	"numberOne",
	"veil",
	"fullart"
], r = {
	...t,
	numberOne: "#1"
};
function i(e) {
	return e instanceof Error ? e.message : "The request failed. Please try again.";
}
// src/shared/focus.ts
var a = {
	mine: "My Quests",
	volume: "Quest Volume",
	profit: "Profitable Quests"
}, o = (e) => [
	e.subjectId,
	e.finish,
	e.requireNumberOne
].join(":"), s = {
	enabled: "Show Focus recommendations during Fusion",
	chase: "Chase tools",
	requests: "Show requested Full Art cards",
	alerts: "Prompt when a chase card is acquired",
	warn: "Warn before buying packs with Fusion focuses"
}, c = {
	requests: "chase",
	alerts: "chase"
};
function l(e, t) {
	let n = c[t];
	return e[t] === !0 && (!n || l(e, n));
}
function u(e) {
	return typeof e == "string" && !!e.trim() && e.length <= 160 && !/(^|\.)piracy$/i.test(e);
}
function d(e) {
	return Array.isArray(e) && e.length <= 3 && e.every(u) && new Set(e).size === e.length;
}
function f(t, n = !1) {
	let r = {}, i = () => {
		if (n) throw Error("Invalid Fusion preferences or chase list.");
	};
	if (t === void 0) return r;
	if (!t || typeof t != "object" || Array.isArray(t)) return i(), r;
	for (let [n, c] of Object.entries(t)) {
		if (!/^[a-z0-9_]{1,24}$/.test(n) || Object.hasOwn(Object.prototype, n) || !c || typeof c != "object" || Array.isArray(c)) {
			i();
			continue;
		}
		let t = {};
		for (let e of Object.keys(s)) Object.hasOwn(c, e) && (typeof c[e] == "boolean" ? t[e] = c[e] : i());
		if (c.goal !== void 0 && (Object.hasOwn(a, c.goal) ? t.goal = c.goal : i()), c.defaults !== void 0 && (d(c.defaults) ? t.defaults = [...c.defaults] : i()), c.chases !== void 0) {
			if (!Array.isArray(c.chases)) {
				i();
				continue;
			}
			let n = /* @__PURE__ */ new Set();
			t.chases = [];
			for (let r of c.chases) typeof r?.subjectId != "string" || !/^[1-9]\d{0,17}$/.test(r.subjectId) || !["any", ...e].includes(r.finish) || typeof r.requireNumberOne != "boolean" || typeof r.collected != "boolean" ? i() : (n.has(o(r)) || t.chases.push({
				subjectId: r.subjectId,
				finish: r.finish,
				requireNumberOne: r.requireNumberOne,
				collected: r.collected
			}), n.add(o(r)));
		}
		r[n] = t;
	}
	return r;
}
// src/shared/diagnostics.ts
var p = [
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
], m = [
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
function h(e) {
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
var g = {};
function _(e, t = 1, n = t) {
	if (!Number.isSafeInteger(t) || t <= 0 || !Number.isSafeInteger(n) || n < 0) return;
	let r = g[e] ??= {
		count: 0,
		total: 0
	};
	r.count = Math.min(2 ** 53 - 1, r.count + t), r.total = Math.min(2 ** 53 - 1, r.total + n);
}
function v() {
	chrome.runtime.onMessage.addListener((e, t, n) => {
		if (t.id !== chrome.runtime.id) return !1;
		if (e?.op === "performanceSamples" && t.frameId === 0 && t.tab && t.url?.startsWith("https://kosmora.io/")) {
			for (let t of m) {
				let n = e.samples?.[t];
				n && _(t, n.count, n.total);
			}
			n(!0);
		} else if (e?.op === "performanceReport" && t.url?.split(/[?#]/)[0] === chrome.runtime.getURL("options.html")) {
			e.reset && (g = {});
			let t = { ...g };
			for (let e of ["Still stale after validation", "Unchanged price validations"]) t[e] ??= {
				count: 0,
				total: 0
			};
			let r = [
				"fresh",
				"pending",
				"failed",
				"deferred"
			];
			for (let e of r) t["Visible prices · " + e] = {
				count: 0,
				total: 0
			};
			return chrome.tabs.query({ url: "https://kosmora.io/*" }).then(async (e) => {
				await Promise.allSettled(e.map(async (e) => {
					if (e.id === void 0) return;
					let n = await chrome.tabs.sendMessage(e.id, { op: "visiblePrices" }, { frameId: 0 });
					for (let e of r) Number.isSafeInteger(n?.[e]) && n[e] >= 0 && (t["Visible prices · " + e].count += n[e]);
				}));
			}).finally(() => n(t)), !0;
		}
		return !1;
	});
}
// src/shared/request-scheduler.ts
var y = {
	background: 0,
	foreground: 1,
	interactive: 2,
	action: 3
}, b = /* @__PURE__ */ new WeakMap();
function x(e, t) {
	return b.set(e, t), e;
}
function S(e) {
	return e && b.get(e) || "foreground";
}
var C = class {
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
		for (let n of this.queue) n.key === e && y[t] > y[n.priority] && (n.priority = t);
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
		for (let n of this.queue) n.key.startsWith(e) && y[t] > y[n.priority] && (n.priority = t);
		this.pump();
	}
	run(e, t, n) {
		return new Promise((r, i) => {
			if (t.aborted) return i(t.reason);
			let a = () => {
				this.queue = this.queue.filter((e) => e !== o), i(t.reason);
			}, o = {
				key: e,
				priority: S(t),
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
}, w = "kosmore.nativeCooldown";
function T() {
	let e = new C(3), t = /* @__PURE__ */ new Map(), n = 0, r = 0, i = 0, a = 0, o = chrome.storage.session.get(w).then((e) => {
		let t = e[w];
		n = Math.max(n, t?.blocked ?? 0), r = Math.max(r, t?.optional ?? 0);
	});
	function s(e, t) {
		!Number.isSafeInteger(e) || e <= Date.now() || (t ? r = Math.max(r, e) : n = Math.max(n, e), _(t ? "Game 429" : "Native 429"), _("Cooldown ms", 1, e - Date.now()), o.then(() => chrome.storage.session.set({ [w]: {
			blocked: n,
			optional: r
		} })));
	}
	let c = (e) => e?.id === chrome.runtime.id && e.tab && e.frameId === 0 && e.url?.startsWith("https://kosmora.io/");
	chrome.runtime.onMessage.addListener((e, t, r) => c(t) ? (e?.op === "nativeLimit" && (s(e.until, e.game === !0), r(!0)), e?.op === "nativeWrite" && (_("Write · " + h(e.path)), o.then(() => r(n)), !0)) : !1), chrome.runtime.onConnect.addListener((l) => {
		if (l.name !== "native-read" || !c(l.sender)) return;
		let u, d = "";
		l.onDisconnect.addListener(() => {
			u && (u.peers.delete(l), u.peers.size && u.leader !== l || (t.get(d) === u && t.delete(d), u.controller.abort(), u.complete?.({ status: 0 })));
		}), l.onMessage.addListener((c) => {
			if (u) {
				u.leader === l && c.result ? u.complete?.(c.result) : (c.promote === "interactive" || c.promote === "foreground") && e.promote(d, c.promote);
				return;
			}
			let { path: f, account: m, action: g } = c;
			if (typeof f != "string" || f.length > 4096) return l.disconnect();
			let v = g ? "action" : c.priority === "interactive" ? "interactive" : c.priority === "background" ? "background" : "foreground", y = !!l.sender?.tab?.incognito;
			if (d = !g && m ? JSON.stringify([
				y,
				m,
				f
			]) : String(++i), u = t.get(d), u) {
				u.peers.add(l), e.promote(d, v), _("Merged reads");
				return;
			}
			let b = u = {
				peers: /* @__PURE__ */ new Set([l]),
				controller: new AbortController()
			};
			t.set(d, b);
			let S = x(b.controller.signal, v);
			e.run(d, S, async () => {
				await o, S.throwIfAborted();
				let e = g ? n : Math.max(n, r);
				if (e > Date.now()) return _("Suppressed reads"), {
					status: 429,
					retryAt: e,
					startedAt: Date.now()
				};
				let t = b.leader = b.peers.values().next().value;
				a++, _("Concurrent reads", 1, a);
				let i = p.find((e) => e === c.feature) ?? (v === "interactive" ? "tooltip" : v === "background" ? "background" : "display");
				_(h(f) + " · " + i + (g ? " (action)" : ""));
				try {
					let e = await new Promise((e, n) => {
						let r = setTimeout(() => n(/* @__PURE__ */ Error("Native read timed out")), 18e3);
						b.complete = (t) => {
							clearTimeout(r), e(t);
						}, t.postMessage({ start: !0 });
					});
					return e.status === 429 && e.retryAt && s(e.retryAt, !1), e;
				} finally {
					a--;
				}
			}).catch(() => ({ status: 0 })).then((e) => {
				t.get(d) === b && t.delete(d);
				for (let t of b.peers) try {
					t.postMessage({ result: e });
				} catch {}
			});
		});
	});
}
// src/shared/card-layout.ts
var E = {
	topLeft: "Top left",
	topRight: "Top right",
	bottomLeft: "Bottom left",
	bottomRight: "Bottom right"
}, D = {
	forSale: "For Sale",
	lowestListed: "Lowest Listed",
	bidCount: "Bid count",
	lastSale: "Last Sale",
	median: "Median",
	auctionIcon: "Auction icon",
	historyIcon: "History icon",
	quest: "Quest",
	friends: "Friends"
}, O = Object.keys(E), ee = Object.keys(D);
function k(e = [], t = [], n = [], r = []) {
	return {
		version: 1,
		corners: {
			topLeft: e,
			topRight: t,
			bottomLeft: n,
			bottomRight: r
		}
	};
}
function te(e) {
	let t = e;
	if (t?.version !== 1 || !t.corners || Object.keys(t.corners).length !== 4) return;
	let n = k(), r = /* @__PURE__ */ new Set();
	for (let e of O) {
		let i = t.corners[e];
		if (!Array.isArray(i) || i.some((e) => !ee.includes(e))) return;
		for (let t of i) r.has(t) || (r.add(t), n.corners[e].push(t));
	}
	return n;
}
function A(e, t = !1) {
	let n = {};
	if (e.overlayLayout !== void 0) {
		let r = te(e.overlayLayout);
		if (r) n.overlayLayout = r;
		else if (t) throw Error("Invalid overlay layout. Choose four corners and known badges.");
	}
	if (e.overlayClickMode === "contextual" || e.overlayClickMode === "direct") n.overlayClickMode = e.overlayClickMode;
	else if (t && e.overlayClickMode !== void 0) throw Error("Invalid overlay click mode.");
	for (let r of ["allowOverlayCancel", "allowOverlayCancelAndRelist"]) if (typeof e[r] == "boolean") n[r] = e[r];
	else if (t && e[r] !== void 0) throw Error("Invalid seller permission.");
	return n;
}
// src/shared/sales-prices.ts
var j = {
	Common: 1,
	Uncommon: 1,
	Rare: 1,
	Epic: 20,
	Legendary: 100,
	Mythic: 500
}, M = 1000000n;
function N(e) {
	let t = e.match(/^(-?)(\d*)(?:\.(\d{0,6}))?$/);
	if (!t || !(t[2] || t[3])) return;
	let n = BigInt(t[2]) * M + BigInt((t[3] ?? "").padEnd(6, "0"));
	return t[1] ? -n : n;
}
function ne(e) {
	let t = e.toLocaleString("en-US", {
		useGrouping: !1,
		maximumFractionDigits: 6
	});
	if (Number(t) === e) return N(t);
}
function P(e, t = 0) {
	return typeof e == "number" && Number.isFinite(e) && e > 0 && e >= t && ne(e) !== void 0;
}
function F(e) {
	return e === 0 || P(e);
}
function I(e) {
	return typeof e == "number" && Number.isSafeInteger(e) && e >= 1;
}
function re(e) {
	if (typeof e != "number" || !Number.isFinite(e)) return;
	let t = N(String(e)), n = BigInt(2 ** 53 - 1);
	if (t !== void 0 && t >= -n && t <= n) return t;
}
function ie(e) {
	return re(e) !== void 0;
}
var L = Object.keys({
	cardOverlaysEnabled: "Enable card overlays",
	showActiveAuctionsOverlay: "Show active auctions icon on cards",
	showLowestListingPriceOverlay: "Show lowest listed price",
	showAuctionBidCounts: "Show bid counts",
	showOnSaleOverlay: "Show For Sale label on cards",
	highlightLowestListings: "Highlight my lowest listings",
	disableLowestListingPulse: "Disable Pulse Animation",
	warnUndercutListings: "Warn when my listing is undercut",
	disableUndercutPulse: "Disable Pulse Animation",
	showSaleHistoryOverlay: "Show sale history icon on cards",
	showLastSalePriceOverlay: "Show price",
	useMedianOverlayPrice: "Use median price",
	showFriendInterestOverlay: "Show interested friends icon on cards",
	showQuestOverlay: "Show quest icon on cards",
	showCustomHighlights: "Show Custom Highlights",
	collectionShowHighlights: "Show highlights in Collection",
	showPriceWarning: "Show price warning",
	collectionShowPriceWarning: "Show in Collection",
	collectionWarningOmitMythic: "Exclude Mythics"
});
function ae(e) {
	return {
		...A(e),
		...Object.fromEntries(L.map((t) => [t, e[t]])),
		collectionHighlightPolicy: e.collectionHighlightPolicy,
		collectionWarningThreshold: e.collectionWarningThreshold
	};
}
function oe(e, t = !1) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e) || !e.settings || typeof e.settings != "object") return;
	let n = {
		disableLowestListingPulse: !1,
		disableUndercutPulse: !1,
		showCustomHighlights: !1,
		collectionShowHighlights: !1,
		collectionHighlightPolicy: "",
		...e.settings
	};
	if (typeof n.collectionHighlightPolicy == "string" && L.every((e) => typeof n[e] == "boolean") && F(n.collectionWarningThreshold)) return t && A(n, !0), {
		enabled: e.enabled,
		settings: ae(n)
	};
}
// src/shared/popup-layout.ts
var R = [
	"market",
	"history",
	"trade",
	"notes"
], z = {
	minWidth: 160,
	minHeight: 120
};
function se(e) {
	return R.some((t) => t === e);
}
var ce = "kosmore.popup.", le = "kosmore.popupPin", ue = "kosmore.friendPopup.";
function B(e) {
	if (!e || typeof e != "object") return null;
	let t = e;
	return [t.left, t.top].every((e) => typeof e == "number" && Number.isFinite(e) && e >= 0 && e <= 1e5) ? {
		left: Math.round(t.left),
		top: Math.round(t.top)
	} : null;
}
function de(e) {
	if (!e || typeof e != "object") return {
		pinned: !1,
		position: null
	};
	let t = e;
	return {
		pinned: t.pinned === !0,
		position: B(t.position),
		...se(t.tab) ? { tab: t.tab } : {}
	};
}
function fe(e, t = z) {
	if (!e || typeof e != "object" || Array.isArray(e)) return !1;
	let n = e;
	return Object.keys(n).every((e) => [
		"pinned",
		"position",
		"width",
		"height",
		"tab"
	].includes(e)) && (n.tab === void 0 || se(n.tab)) && (n.pinned === void 0 || typeof n.pinned == "boolean") && (n.position === void 0 || B(n.position) !== null) && (n.width === void 0 || Number.isFinite(n.width) && n.width >= t.minWidth && n.width <= 1200) && (n.height === void 0 || Number.isFinite(n.height) && n.height >= t.minHeight && n.height <= 1600);
}
// src/shared/collection-tooltip-settings.ts
var pe = {
	enabled: "Enable card hover tooltips",
	tooltipTakesFocus: "Tooltip takes focus",
	closeTooltipWhenAddedToAlbum: "Close Unpinned Tooltips When Added to Album",
	applyCloseBehaviorToPinnedTooltips: "Also Close Pinned Tooltips",
	lockTooltipToBrowserZoom: "Lock to browser zoom",
	useOverlayButtonInsteadOfHover: "Use Overlay Button Instead of Hover",
	outsideClickClosesTooltipOnly: "Outside Click Closes Tooltip Only",
	fullScreenCenteredOnOpen: "Full Screen & Centered on Open"
}, me = {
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
		z.minWidth,
		1200
	],
	popupHeight: [
		"Tooltip height (px)",
		z.minHeight,
		1600
	]
}, he = Object.keys(pe), ge = Object.keys(me);
function _e(e) {
	return {
		...Object.fromEntries([...he, ...ge].map((t) => [t, e[t]])),
		popupPosition: B(e.popupPosition)
	};
}
function ve(e) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e)) return;
	let t = e.settings;
	if (t && he.every((e) => typeof t[e] == "boolean") && (t.popupPosition === null || B(t.popupPosition)) && ge.every((e) => {
		let [, n, r] = me[e];
		return Number.isInteger(t[e]) && t[e] >= n && t[e] <= r;
	})) return {
		enabled: e.enabled,
		settings: _e(t)
	};
}
// src/shared/hotkeys.ts
var ye = [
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
], be = [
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
		label: "Next Pack/Back to Packs",
		help: "On the Packs page, use Pack Spree when available or open the first ready pack in the list."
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
], xe = [
	{
		id: "toggle",
		label: "Show/Hide Pack History",
		help: "Works anywhere in Kosmora when Pack History is enabled."
	},
	{
		id: "closeHistory",
		label: "Close Pack History",
		help: "Escape also closes Pack History."
	},
	{
		id: "newer",
		label: "Newer Opening"
	},
	{
		id: "older",
		label: "Older Opening"
	},
	{
		id: "newest",
		label: "Newest Opening"
	},
	{
		id: "oldest",
		label: "Oldest Opening"
	},
	{
		id: "firstCard",
		label: "Focus First Card"
	},
	{
		id: "lastCard",
		label: "Focus Last Card"
	},
	{
		id: "previousCard",
		label: "Previous Card"
	},
	{
		id: "nextCard",
		label: "Next Card"
	},
	{
		id: "inspect",
		label: "Show Card Tooltip"
	},
	{
		id: "taller",
		label: "Increase Height"
	},
	{
		id: "shorter",
		label: "Decrease Height"
	},
	{
		id: "resetHeight",
		label: "Reset Height"
	}
], Se = [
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
function Ce(e, t = !1) {
	return typeof e == "string" && (/^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2]))$/.test(e) || t && /^(Arrow(?:Up|Down|Left|Right)|Home|End)$/.test(e));
}
function we(e) {
	return `${e.ctrl}-${e.alt}-${e.shift}-${e.meta}-${e.code}`;
}
function Te(e) {
	return e ? [
		...e.ctrl ? ["Ctrl"] : [],
		...e.alt ? ["Alt"] : [],
		...e.shift ? ["Shift"] : [],
		...e.meta ? ["Meta"] : [],
		e.code.replace(/^(Key|Digit)/, "").replace(/^Arrow/, "Arrow ")
	].join(" + ") : "Not set";
}
function Ee(e, t = {}, n = {}, r, i = {}, a = {}, o = {}) {
	let s = /* @__PURE__ */ new Map(), c = De([
		...ye.map(({ id: t, label: n }) => ({
			label: n,
			shortcut: e[t]
		})),
		...be.map(({ id: e, label: n }) => ({
			label: `Pack Openings · ${n}`,
			shortcut: t[e]
		})),
		...Se.map(({ id: e, label: t }) => ({
			label: `Hover Tooltip · ${t}`,
			shortcut: i[e]
		})),
		...xe.map(({ id: e, label: t }) => ({
			label: `Pack History · ${t}`,
			shortcut: o[e]
		}))
	], s);
	if (c) return c;
	for (let e of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
		let t = Object.hasOwn(n, e) ? n[e] : {}, i = De([...Object.entries(t).map(([t, n]) => ({
			label: r?.get(t) ?? `Pinned album ${t} (${e})`,
			shortcut: n
		})), ...(Object.hasOwn(a, e) ? a[e].views : []).map((e) => ({
			label: "Collection View · " + e.name,
			shortcut: e.shortcut
		}))], new Map(s));
		if (i) return i;
	}
}
function De(e, t) {
	for (let { label: n, shortcut: r } of e) {
		if (!r) continue;
		let e = we(r), i = t.get(e);
		if (i) return `${i} and ${n} both use ${Te(r)}. Choose a different shortcut or clear one.`;
		t.set(e, n);
	}
}
function Oe(e, t, n, r, i = {}, a = {}) {
	if (!e || typeof e != "object") return {};
	let o = e, s = [
		...Object.values(n),
		...Object.values(r),
		...Object.values(i),
		...Object.values(a)
	].map(we);
	return Object.fromEntries(Object.entries(t).flatMap(([e, t]) => {
		if (!Object.hasOwn(o, e)) return [];
		let n = Ne(o[e], t.map((e) => ({
			id: e,
			label: e
		})), new Set(s));
		return Object.keys(n).length ? [[e, n]] : [];
	}));
}
function ke(e) {
	return Ne(e, ye);
}
function Ae(e, t) {
	return Ne(e, be, new Set(Object.values(t).map(we)), !0);
}
function je(e, t, n) {
	return Ne(e, Se, new Set([...Object.values(t), ...Object.values(n)].map(we)), !0);
}
function Me(e, t, n, r) {
	let i = [
		...Object.values(t),
		...Object.values(n),
		...Object.values(r)
	];
	return Ne(e, xe, new Set(i.map(we)), !0);
}
function Ne(e, t, n = /* @__PURE__ */ new Set(), r = !1) {
	let i = {};
	if (!e || typeof e != "object") return i;
	let a = e;
	for (let e of t) {
		let t = a[e.id];
		if (!t || typeof t != "object") continue;
		let o = t;
		if (!Ce(o.code, r) || ![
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
		}, c = we(s);
		n.has(c) || (n.add(c), i[e.id] = s);
	}
	return i;
}
// src/shared/collection-views.ts
var Pe = {
	1: "Only",
	hide: "Hide"
}, Fe = {
	duplicates: {
		only: "Doubles",
		none: "Single copy"
	},
	questAll: Pe,
	quest: Pe,
	veil: Pe,
	fullArt: Pe,
	modified: Pe,
	numberOne: Pe,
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
}, Ie = [
	"Common",
	"Uncommon",
	"Rare",
	"Epic",
	"Legendary",
	"Mythic"
], Le = {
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
}, Re = () => ({
	views: [],
	last: null
});
function ze(e, t) {
	return Object.hasOwn(e, t) ? e[t] : Re();
}
function Be(e) {
	let t = {};
	for (let n of Object.keys(Le)) {
		let r = e[n];
		if (typeof r == "string" && r) {
			if (n === "rarity") {
				let e = Ie.filter((e) => r.split(",").includes(e));
				e.length && e.length < Ie.length && (t[n] = e.join(","));
			} else (n === "q" || ["domain", "family"].includes(n) && /^[\w.:-]{1,80}$/.test(r) || Object.hasOwn(Fe[n] ?? {}, r)) && (t[n] = r);
		}
	}
	return t;
}
function Ve(e, t = !1) {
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
		let e = Re();
		for (let n of a.views) {
			if (!n || typeof n.id != "string" || !/^[\w-]{1,80}$/.test(n.id) || typeof n.name != "string" || !n.name.trim() || typeof n.enabled != "boolean" || typeof n.includeSearch != "boolean" || !n.filters || typeof n.filters != "object" || Array.isArray(n.filters) || e.views.some((e) => e.id === n.id)) {
				r();
				continue;
			}
			let i = Be(n.filters);
			t && Object.keys(n.filters).some((e) => i[e] !== n.filters[e]) && r(), n.includeSearch || delete i.q;
			let a = {
				id: n.id,
				name: n.name.trim(),
				enabled: n.enabled,
				includeSearch: n.includeSearch,
				filters: i
			};
			if (n.icon !== void 0 && (typeof n.icon == "string" && /^[a-z0-9_]{1,100}$/.test(n.icon) ? a.icon = n.icon : r()), n.tooltip !== void 0) {
				let e = ve(n.tooltip);
				e ? a.tooltip = e : r();
			}
			if (n.overlays !== void 0) {
				let e = oe(n.overlays, t);
				e ? a.overlays = e : r();
			}
			if (n.shortcut) {
				let e = n.shortcut;
				Ce(e.code) && [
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
function He(e) {
	return Ee(e.hotkeys, e.packOpeningHotkeys, e.pinnedAlbumHotkeys, void 0, e.hoverTooltipHotkeys, e.collectionViews, e.packHistoryHotkeys);
}
function Ue(e, t) {
	return JSON.stringify(e) === JSON.stringify(t);
}
function We(e, t, n) {
	let r = (e) => new Map(e.map((e) => [e.id, e])), i = r(e.views), a = r(t.views), o = r(n.views);
	for (let e of /* @__PURE__ */ new Set([...i.keys(), ...a.keys()])) {
		let t = i.get(e), n = a.get(e);
		if (!Ue(t, n)) {
			if (!Ue(o.get(e), t) && !Ue(o.get(e), n)) throw Error("This view changed in another tab. Reopen the editor to use the latest version.");
			n ? o.set(e, n) : o.delete(e);
		}
	}
	let s = (e) => e.views.map((e) => e.id), c = Ue(s(e), s(t)) ? s(n) : s(t), l = [.../* @__PURE__ */ new Set([...c, ...o.keys()])].flatMap((e) => o.has(e) ? [o.get(e)] : []), u = e.last === t.last ? n.last : t.last;
	return {
		views: l,
		last: l.some((e) => e.id === u) ? u : null
	};
}
function Ge(e, t) {
	if (!e.collectionViewsEnabled) throw Error("Collection Views is off.");
	if ("pin" in t) {
		if (typeof t.pin != "boolean") throw Error("Invalid pin setting.");
		e.collectionViewsPinned = t.pin;
		return;
	}
	let n = t.account, r = Ve({ [n]: t.base }, !0)[n], i = Ve({ [n]: t.edited }, !0)[n], a = We(r, i, ze(e.collectionViews, n));
	e.collectionViews = {
		...e.collectionViews,
		[n]: a
	};
	let o = He(e);
	if (o) throw Error(o);
}
// src/shared/sale-observations.ts
var Ke = (e, t) => ({
	sold: e,
	total: t,
	percent: t ? Math.round(e / t * 100) : null
});
function qe(e, t) {
	let n = 0, r = 0;
	for (let i of t) n += e[i].sold, r += e[i].total;
	return Ke(n, r);
}
function V(e) {
	return e.fullArt ? "fullart" : e.veil === !0 ? "veil" : "plain";
}
// src/shared/market-selection.ts
var Je = [
	"plain",
	"veil",
	"fullart",
	"plain#1",
	"veil#1"
];
function Ye(e) {
	return e.endsWith("#1");
}
function Xe(e) {
	return e === "plain#1" ? "plain" : e === "veil#1" ? "veil" : e;
}
function Ze(e, t) {
	return !t || e === "fullart" ? e : e === "veil" ? "veil#1" : "plain#1";
}
function Qe(e) {
	return typeof e.serial == "number" && Number.isSafeInteger(e.serial) && e.serial > 0 ? e.serial === 1 : typeof e.numberOne == "boolean" ? e.numberOne : void 0;
}
function $e(e) {
	return Ze(V(e.variant), Qe(e));
}
function et(e, t) {
	return Ze(t.finish, t.numberOne) === e;
}
function tt(e, t) {
	return t.finish && t.finish !== Xe(e) ? 0 : e === "fullart" ? t.finish ? 2 : +!t.numberOne : t.numberOne !== void 0 && t.numberOne !== Ye(e) ? 0 : t.finish && t.numberOne !== void 0 ? 2 : 1;
}
function nt(e) {
	let t = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = t.get(n.id);
		t.set(n.id, e ? {
			...n,
			finish: n.finish ?? e.finish,
			numberOne: n.numberOne ?? e.numberOne
		} : n);
	}
	let n = {}, r, i = (e, t) => e.submittedAt > t.submittedAt || e.submittedAt === t.submittedAt && e.id > t.id;
	for (let e of t.values()) {
		(!r || i(e, r)) && (r = e);
		for (let t of Je) {
			let r = n[t], a = tt(t, e);
			a && (!r || a > tt(t, r) || a === tt(t, r) && i(e, r)) && (n[t] = e);
		}
	}
	return {
		latest: r,
		best: n
	};
}
function rt(e, t) {
	let n = t.filter((t) => tt(e, t));
	return n.some((t) => tt(e, t) === 2) ? n.filter((t) => tt(e, t) === 2 || t.group !== "unsold") : n;
}
// src/kosmora/friends.ts
function it(e) {
	if (!Array.isArray(e)) throw Error("Card families are unavailable.");
	let t = /* @__PURE__ */ new Map();
	for (let n of e) {
		let e = H(n), r = U(e.id), i = U(e.name);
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
function H(e) {
	if (!e || typeof e != "object" || Array.isArray(e)) throw Error("Kosmora returned an unfamiliar response.");
	return e;
}
function U(e) {
	if (typeof e != "string") throw Error("Kosmora returned an unfamiliar text value.");
	return e;
}
function at(e) {
	if (typeof e != "number" || !Number.isSafeInteger(e) || e < 0) throw Error("Kosmora returned an unfamiliar count.");
	return e;
}
function ot(e) {
	let t = U(e);
	if (!/^\d{1,18}$/.test(t)) throw Error("Invalid card identifier.");
	return BigInt(t).toString();
}
function W(e) {
	let t = U(e);
	if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(t)) throw Error("Invalid copy or album identifier.");
	return t;
}
function G(e) {
	let t = U(e);
	if (!/^\d+$/.test(t)) throw Error("Invalid market price.");
	return t;
}
function st(e) {
	let t = U(e);
	if (!Number.isFinite(Date.parse(t))) throw Error("Invalid sale date.");
	return t;
}
function ct(e) {
	let t = e.card && typeof e.card == "object" ? H(e.card) : void 0;
	return {
		veil: e.veil === !0,
		fullArt: !!(e.fullArt ?? e.full_art ?? t?.fullArt)
	};
}
function lt(e) {
	let t = H(e), n = ot(t.subjectId), r = t.interest ? H(t.interest) : void 0, i = t.popularity ? H(t.popularity) : void 0;
	if (!Array.isArray(t.copies)) throw Error("Owned copies are unavailable.");
	let a = new Set((Array.isArray(t.trades) ? t.trades : []).flatMap((e) => e && typeof e == "object" && typeof e.copy == "string" ? [e.copy.toLowerCase()] : [])), o = null;
	try {
		o = it(t.families);
	} catch {}
	return {
		subjectId: n,
		name: U(t.name),
		rarity: U(t.rarity),
		families: o,
		interested: r && typeof r.count == "number" ? at(r.count) : null,
		readership: i && typeof i.medianDailyViews == "number" && Number.isFinite(i.medianDailyViews) && i.medianDailyViews >= 0 ? i.medianDailyViews : null,
		readershipSource: i && typeof i.source == "string" ? i.source : void 0,
		copies: t.copies.map((e) => {
			let r = H(e), i = ct(r);
			return {
				id: W(r.id),
				subjectId: n,
				state: U(r.state),
				auctionId: r.auction_id == null ? void 0 : W(r.auction_id),
				...Object.hasOwn(r, "inAlbum") ? { lockedInAlbum: !!r.inAlbum } : {},
				...typeof r.exclusive == "boolean" ? { exclusive: r.exclusive } : {},
				...Array.isArray(t.trades) && typeof r.id == "string" ? { inTrade: a.has(r.id.toLowerCase()) } : {},
				variant: i,
				...typeof r.veil != "boolean" && !i.fullArt && { finishKnown: !1 },
				serial: typeof r.serial == "number" ? r.serial : void 0,
				...typeof r.numberOne == "boolean" && { numberOne: r.numberOne },
				acquiredAt: typeof r.acquired_at == "string" ? r.acquired_at : void 0
			};
		})
	};
}
function ut(e, t) {
	let n = H(H(e).prices), r = at(n.count);
	if (n.days !== 30) throw Error("The market reporting window changed. History is unavailable until the integration is updated.");
	if (!Array.isArray(n.sales)) throw Error("Market history is unavailable.");
	let i = n.sales.map((e) => {
		let n = H(e);
		return {
			auctionId: W(n.auctionId),
			price: G(n.price),
			soldAt: st(n.soldAt),
			...n.numberOne === !0 && { numberOne: !0 },
			finish: t
		};
	});
	return {
		finish: t,
		count: r,
		days: at(n.days),
		median: r ? G(n.median) : null,
		low: r ? G(n.low) : null,
		high: r ? G(n.high) : null,
		sales: i,
		complete: i.length === r
	};
}
function dt(e) {
	let t = H(e), n = W(t.id);
	return Array.isArray(t.cards) ? t.cards.map((e) => {
		let t = H(e), r = ct(t);
		return {
			openingId: n,
			...typeof t.veil != "boolean" && !r.fullArt && { finishKnown: !1 },
			...typeof t.serial == "number" && Number.isSafeInteger(t.serial) && { serial: t.serial },
			slot: at(t.slot),
			subjectId: ot(t.subjectId),
			instanceId: W(t.instanceId),
			rarity: U(t.rarity),
			variant: r
		};
	}) : [];
}
// src/shared/services.ts
var ft = "kosmore.servicesConnectionChanged", K = (e) => typeof e == "string" && /^[1-9]\d{0,17}$/.test(e);
function pt(e) {
	let t = new URL(e.trim());
	if (t.protocol !== "https:" && !(t.protocol === "http:" && ["localhost", "127.0.0.1"].includes(t.hostname)) || t.username || t.password || t.search || t.hash || /[?#]/.test(e) || ["kosmora.io", "developers.kosmora.io"].includes(t.hostname)) throw Error("Use HTTPS, or use HTTP with localhost or 127.0.0.1 for local testing.");
	return t.origin + t.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
}
function mt(e) {
	let { protocol: t, hostname: n } = new URL(e);
	return `${t}//${n}/*`;
}
function ht(e) {
	if (e === "shiny") return "veil";
	if (e === "plain" || e === "fullart") return e;
	throw Error("Invalid card finish.");
}
function gt(e, t) {
	let n = H(e), r = H(n.card);
	if (r.id !== t) throw Error("Card ID mismatch.");
	let i = {};
	function a(e) {
		let t = H(H(n.sales)[e]), r = H(t.last30Days), i = t.lastSale === null ? void 0 : H(t.lastSale), a = H(n.history)[e];
		if (!Array.isArray(a)) throw Error("Daily history unavailable.");
		return {
			days: 30,
			count: at(r.count),
			complete: !1,
			sales: [],
			low: t.low === null ? null : G(t.low),
			median: r.median === null ? null : G(r.median),
			high: t.high === null ? null : G(t.high),
			...i && { lastSale: {
				price: G(i.price),
				soldAt: st(i.at),
				numberOne: e === "numberOne" || i.numberOne === !0
			} },
			daily: a.map((e) => {
				let t = H(e);
				if (typeof t.day != "string" || !/^\d{4}-\d{2}-\d{2}$/.test(t.day)) throw Error("Invalid sales day.");
				return {
					day: t.day,
					count: at(t.count),
					low: G(t.low),
					median: G(t.median),
					high: G(t.high)
				};
			})
		};
	}
	let o = (e) => {
		let t = ht(e), n = a(e);
		return {
			...n,
			finish: t,
			lastSale: n.lastSale && {
				...n.lastSale,
				finish: t
			}
		};
	};
	for (let e of [
		"plain",
		"shiny",
		"fullart"
	]) i[ht(e)] = o(e);
	let s;
	if (H(n.sales).numberOne && Array.isArray(H(n.history).numberOne)) try {
		let e = H(H(n.sales).numberOne).lastSale;
		(e === null || H(e).numberOne === !0) && (s = a("numberOne"));
	} catch {}
	if (!Array.isArray(r.families) || !Array.isArray(r.quests) || !Array.isArray(n.auctions)) throw Error("Invalid card details.");
	return {
		id: t,
		name: U(r.name),
		rarity: U(r.rarity),
		families: r.families.map((e) => {
			let t = H(e);
			return {
				id: U(t.id),
				name: U(t.name)
			};
		}),
		quests: r.quests.map((e) => U(H(e).id)),
		auctions: n.auctions.map((e) => {
			let t = H(e);
			return {
				finish: ht(t.finish),
				...typeof t.numberOne == "boolean" && { numberOne: t.numberOne },
				price: G(t.price),
				...typeof t.bids == "number" && Number.isSafeInteger(t.bids) && t.bids >= 0 && { bids: t.bids },
				endsAt: st(t.endsAt)
			};
		}),
		markets: i,
		...s && { numberOneMarket: s }
	};
}
function _t(e, t) {
	if (!Array.isArray(e)) throw Error("Open listings unavailable.");
	return e.map((e) => {
		let n = H(e);
		if (H(n.card).id !== t || typeof n.id != "string" || !/^[0-9a-f]{24}$/.test(n.id)) throw Error("Invalid listing.");
		return {
			id: n.id,
			finish: ht(n.finish),
			...typeof n.numberOne == "boolean" && { numberOne: n.numberOne },
			startPrice: G(n.startPrice),
			...typeof n.price == "string" && /^\d+$/.test(n.price) && { price: n.price },
			...typeof n.bids == "number" && Number.isSafeInteger(n.bids) && n.bids >= 0 && { bids: n.bids },
			endsAt: st(n.endsAt)
		};
	});
}
// src/kosmora/my-listings.ts
var q = [
	"selling",
	"sold",
	"unsold"
], vt = () => ({
	selling: 50,
	sold: 50,
	unsold: 50
});
function J(e) {
	if (typeof e == "string") try {
		return W(e).toLowerCase();
	} catch {
		return;
	}
}
var yt = (e) => /^cancel/i.test(e ?? "");
function bt(e) {
	if (e === "expired" || yt(e)) return "unsold";
	if (e === "sold") return "sold";
	if (e === "open") return "selling";
}
function xt(e) {
	let { state: t, endsAt: n } = e;
	if (typeof t != "string" || typeof n != "string" || !Number.isFinite(Date.parse(n))) return;
	let r = bt(t);
	if (r) return {
		group: r,
		state: t,
		endsAt: n
	};
}
function St(e) {
	if (!e || typeof e != "object") return !1;
	let { copyId: t, outcome: n } = e;
	return (t !== void 0 || n !== void 0) && (t === void 0 || typeof t == "string" && J(t) === t) && (n === void 0 || !!n && typeof n == "object" && xt({
		state: n.state,
		endsAt: n.endsAt
	})?.group === n.group && q.includes(n.group));
}
function Ct(e, t) {
	let n = t.copyId ?? e.copyId, r = e.group ?? bt(e.state), i = r === "sold" || r === "unsold" ? void 0 : t.outcome;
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
function wt(e) {
	try {
		let t = H(e);
		return W(t.id), ot(t.subjectId), st(t.endsAt), G(t.startPrice), U(t.state), q.includes(t.group) && (t.numberOne === void 0 || typeof t.numberOne == "boolean") && (t.copyId === void 0 || J(t.copyId) === t.copyId) && [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish));
	} catch {
		return !1;
	}
}
function Tt(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return Et(t.limits) && Array.isArray(t.listings) && t.listings.every(wt) && [t.totals, t.counts].every((e) => e && q.every((t) => Number.isSafeInteger(e[t]) && e[t] >= 0)) && (t.startedAt === void 0 || Number.isFinite(t.startedAt) && t.startedAt >= 0) && Number.isFinite(t.fetchedAt) && t.fetchedAt >= 0;
}
function Et(e) {
	return !e || typeof e != "object" ? !1 : q.every((t) => {
		let n = e[t];
		return Number.isInteger(n) && n >= 1 && n <= 1e6;
	});
}
var Dt = (e) => q.every((t) => e.counts[t] >= e.totals[t]);
function Ot(e, t = q) {
	let n = { ...e.limits };
	for (let r of t) if (e.counts[r] < e.totals[r] && (n[r] = Math.min(e.totals[r], Math.max(n[r] * 2, 50)), n[r] <= e.limits[r])) throw Error("Your listing history stopped before all auctions were returned.");
	return n;
}
// src/kosmora/listing-capture.ts
function kt(e) {
	try {
		let t = H(e);
		return W(t.auctionId), typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0 && (t.startPrice === void 0 || G(t.startPrice) === t.startPrice) && (t.copyId === void 0 || J(t.copyId) === t.copyId);
	} catch {
		return !1;
	}
}
function At(e) {
	try {
		let t = H(e);
		return W(t.id) === t.id && (t.numberOne === void 0 || typeof t.numberOne == "boolean") && (t.finish === void 0 || [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish))) && ot(t.subjectId) === t.subjectId && G(t.startPrice) === t.startPrice && (t.copyId === void 0 || J(t.copyId) === t.copyId) && typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0;
	} catch {
		return !1;
	}
}
// src/shared/sale-status.ts
var jt = (e) => e === "plain" || e === "veil" || e === "fullart", Mt = (e) => "kosmore.saleStatus." + e, Nt = 864e5;
function Pt(e) {
	return !!e && typeof e.auctionId == "string" && J(e.auctionId) === e.auctionId && (e.subjectId === void 0 || K(e.subjectId)) && (e.numberOne === void 0 || typeof e.numberOne == "boolean") && (e.finish === void 0 || jt(e.finish)) && (e.startPrice === void 0 || e.kind === "listed" && typeof e.startPrice == "string" && /^\d+$/.test(e.startPrice)) && (e.copyId === void 0 || J(e.copyId) === e.copyId) && (e.relistOf === void 0 || J(e.relistOf) === e.relistOf) && (e.kind === "listed" || e.kind === "canceled") && Number.isSafeInteger(e.at) && e.at > 0 && e.at <= Date.now();
}
function Ft(e, t, n, r = Date.now()) {
	let i = { ...e };
	for (let { auctionId: e, subjectId: n, copyId: r, relistOf: a, kind: o, at: s, finish: c, numberOne: l, startPrice: u } of t) {
		let t = i[e];
		i[e] = {
			...t,
			subjectId: t?.subjectId ?? n,
			...c && { finish: c },
			...l !== void 0 && { numberOne: l },
			...u !== void 0 && o === "listed" && { startPrice: u },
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
		let n = a.get(e), r = t.relistOf ? a.get(t.relistOf) : void 0, c = t.copyId ?? n?.copyId ?? r?.copyId, l = t.subjectId ?? n?.subjectId ?? r?.subjectId ?? (c && o.get(c)), u = t.finish ?? n?.finish ?? r?.finish ?? (c ? s.get(c) : void 0), d = t.startPrice ?? n?.startPrice, f = t.numberOne ?? n?.numberOne ?? r?.numberOne;
		(l !== t.subjectId || c !== t.copyId || u !== t.finish || f !== t.numberOne || d !== t.startPrice) && (i[e] = {
			...t,
			subjectId: l,
			copyId: c,
			...u && { finish: u },
			...f !== void 0 && { numberOne: f },
			...d !== void 0 && { startPrice: d }
		}, a.set(e, i[e]), l && c && o.set(c, l));
	}
	for (let [e, t] of Object.entries(i)) Math.max(t.listed ?? 0, t.canceled ?? 0) <= r - Nt && delete i[e];
	return i;
}
function It(e) {
	let t = new Set(e.auctionIds);
	return {
		at: e.at,
		until: e.at + Nt,
		count: t.size,
		auctionIds: t,
		finishes: e.finishes
	};
}
function Lt(e, t, n, r = Date.now(), i, a) {
	let o = Math.max(n?.at ?? 0, r - Nt), s = n?.count ?? 0, c = !1;
	for (let [l, u] of Object.entries(e)) {
		if (u.subjectId !== t || a && (u.finish && u.numberOne !== void 0 ? Ze(u.finish, u.numberOne) : i?.finishes?.[l] ?? u.finish) !== a) continue;
		let e = (u.listed ?? 0) > o, d = (u.canceled ?? 0) > o;
		if (u.listed !== void 0 && u.canceled === void 0 && n?.count === 0 && !n.auctionIds && u.listed >= n.at - 3e5 && u.listed > r - Nt && (!i || u.listed >= i.at || i.auctionIds?.has(l))) return !0;
		if (e || d) {
			if (c = !0, e && u.canceled === void 0) return !0;
			d && (n?.auctionIds ? n.auctionIds.has(l) : !e) && s--;
		}
	}
	return c ? s > 0 : void 0;
}
// src/shared/messages.ts
var Rt = (e) => typeof e == "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(e);
function zt(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return Rt(t.requestId) && (t.op === "focusChoice" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && (typeof t.collected == "string" && t.collected.length <= 64 || [
		"mine",
		"volume",
		"profit"
	].includes(t.goal ?? "")) || t.op === "listingCopiesObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && /^[1-9]\d{0,17}$/.test(t.subjectId) && t.copies && Number.isSafeInteger(t.copies.at) && t.copies.at > 0 && t.copies.at <= Date.now() && (t.copies.finishes === void 0 || t.copies.finishes !== null && typeof t.copies.finishes == "object" && Object.entries(t.copies.finishes).every(([e, t]) => J(e) === e && Je.includes(t))) && Array.isArray(t.copies.auctionIds) && t.copies.auctionIds.every((e) => typeof e == "string" && J(e) === e) || t.op === "listingObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && t.subjectId === "0" && Array.isArray(t.rows) && (t.saveHistory === void 0 || typeof t.saveHistory == "boolean") && t.rows.length <= 500 && t.rows.every(wt) || [
		"listingCache",
		"listingSavedPrice",
		"listingAccountVerified",
		"listingInvalidate",
		"listingHistory",
		"listingRecord",
		"listingMetadata"
	].includes(t.op) && "accountKey" in t && "subjectId" in t && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && typeof t.subjectId == "string" && /^\d+$/.test(t.subjectId) && (t.op !== "listingSavedPrice" || t.market === void 0 || Je.includes(t.market)) && (t.op !== "listingRecord" || Array.isArray(t.records) && t.records.length <= 500 && t.records.every(At) && (t.changes === void 0 || Array.isArray(t.changes) && t.changes.length <= 500 && t.changes.every(Pt)) && (t.receipts === void 0 || Array.isArray(t.receipts) && t.receipts.length <= 500 && t.receipts.every(kt))) && (t.op !== "listingMetadata" || Array.isArray(t.metadata) && t.metadata.length <= 100 && t.metadata.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] == "string" && J(e[0]) === e[0] && St(e[1]))) && (t.op !== "listingHistory" || ["more", "refresh"].includes(t.mode) && (t.limits === void 0 || Et(t.limits))) || t.op === "listingCancel" && Rt(t.target) || t.op === "openOptions" && (t.section === void 0 || t.section === "stat-boxes" || t.section === "focus-tools") || [
		"sessions",
		"popupState",
		"popupActive",
		"friendPopupState",
		"browserZoom",
		"checkRelease"
	].includes(t.op) || (t.op === "popupLayout" && fe(t.change) || t.op === "setTooltipScale" && Number.isInteger(t.percent) && t.percent >= 20 && t.percent <= 200) && (t.view === void 0 || typeof t.view?.account == "string" && /^[a-z0-9_]{1,24}$/.test(t.view.account) && typeof t.view.id == "string" && /^[\w-]{1,80}$/.test(t.view.id)) || t.op === "setPackHistoryHeight" && Number.isInteger(t.height) && t.height >= 0 && t.height <= 1600 || t.op === "friendPopupLayout" && fe(t.change, {
		minWidth: 240,
		minHeight: 160
	}) || (t.op === "albums" || t.op === "families") && Number.isInteger(t.tabId) && t.tabId >= 0 && /^[a-z0-9_]{1,24}$/.test(t.accountKey));
}
// src/shared/market-reports.ts
var Bt = [
	"plain",
	"shiny",
	"fullart"
], Vt = {
	plain: "Plain",
	shiny: "Shiny",
	fullart: "Full Art",
	all: "All finishes"
}, Ht = Object.keys({
	sales: "Most sold",
	demand: "Rising demand",
	price: "Rising prices",
	consistent: "Consistent sellers",
	copies: "Most copies sold",
	distinct: "Most distinct cards sold",
	rising: "Rising families",
	falling: "Falling families"
}), Ut = {
	days: 30,
	firstUse: !0,
	automatic: !0,
	fill: !0,
	fallback: !0,
	latest: !1,
	finish: "plain",
	rememberFilters: !1,
	rememberSort: !1,
	comparisons: !0,
	summary: !0,
	trends: !0,
	quests: !0,
	rarity: !0,
	explorer: !0,
	detailedProgress: !0,
	storage: !0,
	minSales: 5,
	risingDistinct: !1,
	fallingDistinct: !1,
	panels: Object.fromEntries(Ht.map((e) => [e, {
		visible: !0,
		limit: 5
	}]))
};
function Wt(e) {
	let t = structuredClone(Ut);
	if (!e) return t;
	for (let n of Object.keys(t)) typeof t[n] == "boolean" && typeof e[n] == "boolean" && Object.assign(t, { [n]: e[n] });
	[
		3,
		7,
		15,
		30
	].includes(e.days) && (t.days = e.days), e.finish && Object.hasOwn(Vt, e.finish) && (t.finish = e.finish), [
		1,
		2,
		3,
		5,
		10,
		20
	].includes(e.minSales) && (t.minSales = e.minSales);
	for (let n of Ht) {
		let r = e.panels?.[n];
		typeof r?.visible == "boolean" && (t.panels[n].visible = r.visible), r && [
			3,
			5,
			10,
			20
		].includes(r.limit) && (t.panels[n].limit = r.limit);
	}
	return t;
}
var Gt = (e, t) => new Date(Date.parse(e) + t * 864e5).toISOString().slice(0, 10), Kt = () => (/* @__PURE__ */ new Date(Date.now() - 864e5)).toISOString().slice(0, 10), qt = (e) => typeof e == "string" && /^\d{4}-\d\d-\d\d$/.test(e) && Number.isFinite(Date.parse(e)) && Gt(e, 0) === e;
function Jt(e) {
	return e && Number.isSafeInteger(e.sales) && e.sales >= 0 && Number.isFinite(e.volume) && e.volume >= 0 && typeof e.estimated == "boolean";
}
function Yt(e) {
	return e && typeof e.id == "string" && e.id.length > 0 && typeof e.name == "string";
}
function Xt(e) {
	return Jt(e) && e.sales > 0 && Number.isFinite(e.low) && Number.isFinite(e.high) && e.low >= 0 && e.high >= e.low && (e.median === null || Number.isFinite(e.median) && e.median >= e.low && e.median <= e.high);
}
function Zt(e) {
	if (!e || e.type !== "report" || !qt(e.day) || typeof e.published != "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}\+00:00$/.test(e.published) || !Number.isFinite(Date.parse(e.published)) || typeof e.plainSalesOnly != "boolean" || !Jt(e.market) || !Jt(e.questMarket)) return !1;
	let t = e.seller;
	if (t === null) return Array.isArray(e.legacyQuests) && e.legacyQuests.every((e) => Yt(e) && Jt(e.metrics));
	if (!t || t.schema !== 1 || !Number.isSafeInteger(t.total) || !Number.isSafeInteger(t.observed) || t.observed < 0 || !Array.isArray(t.uncovered) || !t.uncovered.every((e) => typeof e == "string" && e.length > 0) || !Array.isArray(t.withoutSales) || !t.withoutSales.every((e) => typeof e == "string" && e.length > 0) || (/* @__PURE__ */ new Set([...t.uncovered, ...t.withoutSales])).size !== t.uncovered.length + t.withoutSales.length || t.total !== t.observed + t.uncovered.length || !Array.isArray(t.cards) || t.cards.length > t.total) return !1;
	let n = new Set(t.withoutSales);
	return t.cards.every((e) => !Yt(e) || n.has(e.id) || typeof e.rarity != "string" || ![e.quests, e.families].every((e) => Array.isArray(e) && e.every(Yt)) || !e.finishes || !Object.keys(e.finishes).length ? !1 : (n.add(e.id), Object.entries(e.finishes).every(([e, t]) => Bt.some((t) => t === e) && Xt(t)))) && (/* @__PURE__ */ new Set([...n, ...t.uncovered])).size === t.total;
}
async function Qt(e, t, n, r, i) {
	let a = e.getReader(), o = new TextDecoder("utf-8", { fatal: !0 }), s = "", c, l = "", u = 0, d = !1, f = () => /* @__PURE__ */ Error("Incomplete or invalid report download. Retry to resume.");
	try {
		for (;;) {
			let e = await a.read();
			if (e.done) break;
			i(e.value.length), s += o.decode(e.value, { stream: !0 });
			let p;
			for (; (p = s.indexOf("\n")) !== -1;) {
				let e = s.slice(0, p);
				s = s.slice(p + 1);
				let i = JSON.parse(e);
				if (d) throw f();
				if (!c) {
					let e = i;
					if (!e || e.type !== "start" || e.schema !== 1 || !qt(e.yesterday) || typeof e.pending != "boolean" || !Number.isInteger(e.count) || e.count < 1 || e.count > t || !Array.isArray(e.missing) || !e.missing.every((n) => qt(n) && n <= e.yesterday && n > Gt(e.yesterday, -t)) || new Set(e.missing).size !== e.missing.length || !Array.isArray(e.dates) || e.dates.length !== e.count || !e.dates.every((n, r) => qt(n) && n <= e.yesterday && n > Gt(e.yesterday, -t) && !e.missing.includes(n) && (!r || n < e.dates[r - 1])) || e.missing.includes(e.yesterday) !== e.pending) throw f();
					c = e, n(c);
				} else if (i?.type === "end") {
					if (u !== c.count || i.count !== u) throw f();
					d = !0;
				} else {
					if (!Zt(i) || i.day !== c.dates[u] || i.day > c.yesterday || i.day <= Gt(c.yesterday, -t) || c.missing.includes(i.day) || l && i.day >= l || u >= c.count) throw f();
					l = i.day, await r(i), u++;
				}
			}
		}
		if (!d || s || o.decode()) throw f();
	} finally {
		await a.cancel().catch(() => {}), a.releaseLock();
	}
}
// src/shared/highlight-colors.ts
var $t = "#42EFDC", en = {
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
function tn(e) {
	return typeof e == "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(e);
}
// src/shared/expression-values.ts
var nn = 1000000n;
function rn(e, t) {
	if (!t) throw Error("Division by zero.");
	let n = e < 0n == t < 0n, r = (e) => e < 0n ? -e : e, i = (r(e) + r(t) / 2n) / r(t);
	return n ? i : -i;
}
new Map(Object.keys(j).map((e) => ["Card.Is" + e, e]));
var an = {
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
function on(e, t, n = !1) {
	return {
		args: ["decimal"],
		result: "decimal",
		description: e,
		variadic: n,
		run: (e) => t(e)
	};
}
var sn = (e) => e.reduce((e, t) => e + t, 0n), cn = {
	...Object.fromEntries(Object.entries(en).map(([e, t]) => [e, {
		args: [],
		result: "text",
		description: "Return " + t + ".",
		run: () => t
	}])),
	Percentage: {
		args: ["decimal", "decimal"],
		result: "decimal",
		description: "Percentage(partialValue, totalValue) returns the partial value as a percent of the total.",
		run: ([e, t]) => rn(e * 100n * nn, t)
	},
	Sum: on("Add the supplied numbers.", sn, !0),
	Avg: on("Arithmetic mean of the supplied numbers.", (e) => rn(sn(e), BigInt(e.length)), !0),
	Min: on("Smallest supplied number.", (e) => e.reduce((e, t) => e < t ? e : t), !0),
	Max: on("Largest supplied number.", (e) => e.reduce((e, t) => e > t ? e : t), !0),
	Round: on("Round to the nearest whole number, ties away from zero.", ([e]) => rn(e, nn) * nn),
	Floor: on("Round down to a whole number.", ([e]) => (e / nn - (e % 1000000n < 0n ? 1n : 0n)) * nn),
	Ceil: on("Round up to a whole number.", ([e]) => (e / nn + (e % 1000000n > 0n ? 1n : 0n)) * nn),
	Abs: on("Absolute value.", ([e]) => e < 0n ? -e : e),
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
		run: ([e]) => BigInt(e.length) * nn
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
function ln(e) {
	return !e.trim() || e.startsWith("//");
}
function un(e) {
	return [...e.matchAll(/\s+|\/\/[^\r\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(?<unfinished>"(?:\\.|[^"\\\n])*\\?|'(?:\\.|[^'\\\n])*\\?)|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|&&|\|\||==|!=|>=|<=|./gs)].map((e) => ({
		text: e[0],
		at: e.index,
		unfinished: !!e.groups?.unfinished
	}));
}
// src/shared/pricing-functions.ts
function dn(e) {
	if (!Array.isArray(e)) throw Error("Expected a list of pricing functions.");
	let t = /* @__PURE__ */ new Set();
	return e.map((e) => {
		if (!e || typeof e.name != "string" || !/^[A-Za-z_]\w*$/.test(e.name) || e.name in cn || e.name in an || /^(if|else|return|true|false|null|Card|CurrentPrice)$/.test(e.name)) throw Error("Use a callable function name distinct from built-in names and keywords.");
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
function fn(e) {
	let t = /* @__PURE__ */ new Map();
	if (!Array.isArray(e)) return {
		definitions: dn(e),
		names: t
	};
	let n = new Set(e.map((e) => e?.name));
	for (let e of [
		"Percentage",
		"ClearAll",
		...Object.keys(en)
	]) {
		if (!n.has(e)) continue;
		let r = 2;
		for (; n.has(e + "_" + r);) r++;
		t.set(e, e + "_" + r);
	}
	return {
		definitions: dn(t.size ? e.map((e) => typeof e?.source == "string" ? {
			...e,
			name: t.get(e.name) ?? e.name,
			source: pn(e.source, t, !0)
		} : e) : e),
		names: t
	};
}
function pn(e, t, n = !1) {
	if (!t.size) return e;
	let r = un(e), i = "", a = "";
	for (let e = r.length - 1; e >= 0; e--) {
		let o = r[e];
		if (ln(o.text)) continue;
		let s = o.text;
		i !== "(" || n && a !== ")" || (o.text = t.get(s) ?? s), a = i, i = s;
	}
	return r.map((e) => e.text).join("");
}
function mn(e, t, n = !1) {
	return t.size ? {
		...e,
		rules: e.rules.map((e) => e.expression ? {
			...e,
			expression: {
				...e.expression,
				source: pn(e.expression.source, t, n)
			}
		} : e)
	} : e;
}
// src/shared/pricing-policies.ts
var hn = {
	FullArt: 1e5,
	Shiny: 5e3,
	NumberOne: 5e3
};
function gn(e, t = e.find((e) => e.enabled !== !1 && e.isDefault)?.id) {
	return e.some((e) => e.enabled !== !1 && e.id === t) || (t = e.find((e) => e.enabled !== !1)?.id), e.map((e) => ({
		...e,
		isDefault: e.id === t
	}));
}
var _n = "first-use", vn = "kosmore-example-policy", yn = "Example Policy";
function bn(e, t, n = _n) {
	if (n === "first-use" && (t || e.length > 0) || e.some((e) => e.id === vn || e.name.toLowerCase() === yn.toLowerCase())) return e;
	let r = {
		id: vn,
		name: yn,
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
	return gn([...e, r]);
}
function xn() {
	return {
		id: "kosmore-highlight-example",
		name: "Example Policy",
		isDefault: !0,
		description: "Highlight shiny cards using the policy’s default color.",
		defaultColor: $t,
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
function Sn(e) {
	if (!Array.isArray(e)) return [];
	let t = /* @__PURE__ */ new Set();
	return e.filter((e) => !e || typeof e.id != "string" || !e.id.trim() || t.has(e.id) || typeof e.name != "string" || !e.name.trim() ? !1 : (t.add(e.id), !0));
}
function Cn(e, t = !1) {
	return gn(Sn(e).map((e) => ({
		id: e.id,
		name: e.name.trim(),
		...typeof e.description == "string" && e.description.trim() && { description: e.description.trim() },
		isDefault: e.isDefault === !0,
		...e.enabled === !1 && { enabled: !1 },
		...t && { defaultColor: tn(e.defaultColor) ? e.defaultColor : "#42EFDC" },
		...!t && e.minimums && typeof e.minimums == "object" ? { minimums: Object.fromEntries(Object.entries(e.minimums).filter(([e, t]) => (Object.hasOwn(j, e) || Object.hasOwn(hn, e)) && P(t, Object.hasOwn(j, e) ? j[e] : 0))) } : {},
		rules: Sn(e.rules).map((e) => ({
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
var wn = [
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
			title: e.complete ? "Completed sales across the selected variants." : "Incomplete while one or more variants are unavailable."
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
		description: "Estimated share sold for the selected variants. Uses 30 days of locally cached sales and auction history, including stale data. The estimate divides sales by sales plus known unsold and still-open listings. Enabling it makes no additional requests.",
		source: "observed",
		preview: { value: "67% · 3" },
		read: (e) => Tn(e)
	}
];
function Tn(e) {
	if (!e.saleRates) return {
		value: "—",
		title: "Loading card details…"
	};
	let t = qe(e.saleRates, e.finishes), i = `${n.filter((t) => e.finishes.includes(t)).map((t) => {
		let n = e.saleRates[t];
		return `${r[t]}: ${n.total ? `${n.sold} of ${n.total} sold` : "none observed"}`;
	}).join(" · ")}. Estimated from locally cached sales, unsold outcomes and open auctions over 30 days. Cached snapshots may be stale.`;
	return t.percent === null ? {
		value: "—",
		title: i
	} : {
		value: `${t.percent}% · ${t.total}`,
		title: i
	};
}
var En = () => wn.map(({ id: e }) => ({
	id: e,
	enabled: !0
}));
function Dn(e) {
	if (!Array.isArray(e)) return En();
	let t = new Map(wn.map((e) => [e.id, e])), n = /* @__PURE__ */ new Set(), r = [];
	for (let i of e) {
		if (!i || typeof i != "object") continue;
		let { id: e, enabled: a } = i;
		e && t.has(e) && !n.has(e) && (n.add(e), r.push({
			id: e,
			enabled: typeof a != "boolean" || a
		}));
	}
	return [...r, ...En().filter((e) => !n.has(e.id))];
}
function On(e, t = "per friend") {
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
var Y = "kosmore.settings", kn = () => ({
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
	packHistoryEnabled: !0,
	packHistoryHotkeysEnabled: !0,
	packHistoryHeight: 0,
	showPackHistoryButton: !0,
	packOpeningHotkeysEnabled: !1,
	anyKeyDismissesFoundPack: !0,
	autoSkipOpening: !1,
	autoDismissFoundPack: !1,
	showRemainingPackCount: !0,
	showCustomHighlights: !1,
	packShowHighlights: !1,
	packHistoryShowHighlights: !1,
	marketShowHighlights: !1,
	collectionShowHighlights: !1,
	albumsShowHighlights: !1,
	fusionPreviewShowHighlights: !1,
	fusionResultsShowHighlights: !1,
	packHighlightPolicy: "",
	packHistoryHighlightPolicy: "",
	marketHighlightPolicy: "",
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
	salesCustomMinimums: { ...j },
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
	disableLowestListingPulse: !1,
	warnUndercutListings: !1,
	disableUndercutPulse: !1,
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
	reportsEnabled: !0,
	reports: Wt(),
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
	stats: En(),
	hotkeys: {},
	packOpeningHotkeys: {},
	packHistoryHotkeys: {},
	hoverTooltipHotkeys: {},
	pinnedAlbums: {},
	pinnedAlbumHotkeys: {}
});
function An(e) {
	let t = kn();
	if (!e || typeof e != "object") return t;
	let n = e;
	if (n.schemaVersion !== 1) return t;
	n.popOutMode === "pictureInPicture" && (t.popOutMode = n.popOutMode), t.reports = Wt(n.reports), Object.assign(t, A(n)), n.focusAccounts !== void 0 && (t.focusAccounts = f(n.focusAccounts)), t.collectionViews = Ve(n.collectionViews), t.salesPricingPolicies = Cn(n.salesPricingPolicies), t.highlightPolicies = Cn(n.highlightPolicies, !0), t.hasHadHighlightPolicy = n.hasHadHighlightPolicy === !0 || t.highlightPolicies.length > 0;
	for (let e of [
		"packHighlightPolicy",
		"packHistoryHighlightPolicy",
		"marketHighlightPolicy",
		"collectionHighlightPolicy",
		"albumsHighlightPolicy",
		"fusionPreviewHighlightPolicy",
		"fusionResultsHighlightPolicy"
	]) typeof n[e] == "string" && t.highlightPolicies.some((t) => t.id === n[e] && t.enabled !== !1) && (t[e] = n[e]);
	if (n.salesPricingFunctions !== void 0) try {
		let { definitions: e, names: r } = fn(n.salesPricingFunctions);
		t.salesPricingFunctions = e, r.size && (t.highlightPolicies = t.highlightPolicies.map((e) => mn(e, r, !0))), r.size && (t.salesPricingPolicies = t.salesPricingPolicies.map((e) => mn(e, r, !0)));
	} catch {}
	if (t.hasHadPricingPolicy = n.hasHadPricingPolicy === !0 || t.salesPricingPolicies.length > 0, t.stats = Dn(n.stats), t.hotkeys = ke(n.hotkeys), t.packOpeningHotkeys = Ae(n.packOpeningHotkeys, t.hotkeys), t.hoverTooltipHotkeys = je(n.hoverTooltipHotkeys, t.hotkeys, t.packOpeningHotkeys), t.packHistoryHotkeys = Me(n.packHistoryHotkeys, t.hotkeys, t.packOpeningHotkeys, t.hoverTooltipHotkeys), t.popupPosition = B(n.popupPosition), t.friendTooltipPosition = B(n.friendTooltipPosition), Array.isArray(n.familyBlacklist) && n.familyBlacklist.every((e) => typeof e == "string")) try {
		t.familyBlacklist = On(n.familyBlacklist, "in the family blacklist");
	} catch {}
	typeof n.enabled == "boolean" && (t.enabled = n.enabled);
	for (let e of /* @__PURE__ */ "disableHoverTooltipInPulsar.disableCardOverlaysInPulsar.disableHoverTooltipInVortex.disableHoverTooltipOnFullArts.disableHoverTooltipOnUserProfiles.disableHoverTooltipInTomes.disableCardOverlaysInVortex.disableCardOverlaysOnFullArts.disableCardOverlaysOnUserProfiles.disableCardOverlaysInTomes.useOverlayButtonInsteadOfHover.tooltipTakesFocus.outsideClickClosesTooltipOnly.fullScreenCenteredOnOpen.lockTooltipToBrowserZoom.enablePopOuts.lockFriendTooltipToBrowserZoom.socialEnabled.socialRemindersMasterEnabled.profileRemindersEnabled.profileRemindersPinned.socialRemindersEnabled.socialRemindersPinned.tradeRemindersEnabled.showTradeFamilyBadges.showTradePossibleInterest.tradeRaritySymbols.showTradeNotes.tradeNotesPinned.showTradeFamilyOverlay.showVortexFamilyOverlay.collectionViewsEnabled.collectionViewsRestore.collectionViewsControls.collectionViewsCreate.collectionViewsUpdate.collectionViewsEdit.collectionViewsHotkeys.collectionViewsAnywhere.collectionViewsPinned.reportsEnabled.fusionSettingsEnabled.fusionShowPriceWarning.fusionReviewOverlayButton.fusionReviewOverlayButtonDisableWhenPoppedOut.fusionReviewOutsideClickOnly.fusionReviewOutsideClickOnlyDisableWhenPoppedOut.familyImpactOverlaysEnabled.useFamilyBlacklist.showSalesFamilyOverlay.friendTooltipEnabled.hotkeysEnabled.navigationHotkeysEnabled.hoverTooltipHotkeysEnabled.packOpeningsEnabled.packHistoryEnabled.showPackHistoryButton.packOpeningHotkeysEnabled.packHistoryHotkeysEnabled.anyKeyDismissesFoundPack.autoSkipOpening.autoDismissFoundPack.showRemainingPackCount.packShowPriceWarning.packWarningOmitMythic.showCustomHighlights.packShowHighlights.packHistoryShowHighlights.marketShowHighlights.collectionShowHighlights.albumsShowHighlights.fusionPreviewShowHighlights.fusionResultsShowHighlights.showPriceWarning.collectionShowPriceWarning.collectionWarningOmitMythic.albumsShowPriceWarning.albumsWarningOmitMythic.cardOverlaysEnabled.showAuctionBidCounts.highlightLowestListings.disableLowestListingPulse.warnUndercutListings.disableUndercutPulse.salesOverlaysEnabled.showSalesLastSale.salesLastSaleSetsPrice.showSalesMedian.salesMedianSetsPrice.useMedianOverlayPrice.showSalesLowestListing.salesLowestListingSetsPrice.showSalesMyLastListing.salesMyLastListingSetsPrice.salesDiscountEnabled.salesCustomPricingEnabled.salesCustomMinimumsEnabled.salesQuickPricesEnabled.statBoxesEnabled.pinnedAlbumsEnabled".split(".")) typeof n[e] == "boolean" && (t[e] = n[e]);
	for (let e of [
		"salesLastSaleAdjustment",
		"salesMedianAdjustment",
		"salesLowestListingAdjustment",
		"salesMyLastListingAdjustment"
	]) ie(n[e]) && (t[e] = n[e]);
	for (let e of [
		"fusionWarningThreshold",
		"packWarningThreshold",
		"collectionWarningThreshold",
		"albumsWarningThreshold"
	]) F(n[e]) && (t[e] = n[e]);
	P(n.salesDiscountAmount, 1) && (t.salesDiscountAmount = n.salesDiscountAmount), n.salesDiscountMode === "percent" && (t.salesDiscountMode = "percent"), I(n.salesDiscountThreshold) && (t.salesDiscountThreshold = n.salesDiscountThreshold), Array.isArray(n.salesQuickPrices) && (t.salesQuickPrices = n.salesQuickPrices.filter((e) => P(e)));
	for (let e of Object.keys(j)) {
		let r = n.salesCustomMinimums?.[e];
		P(r, j[e]) && (t.salesCustomMinimums[e] = r);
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
			z.minWidth,
			1200
		],
		[
			"tooltipUiScale",
			20,
			200
		],
		[
			"popupHeight",
			z.minHeight,
			1600
		],
		[
			"packHistoryHeight",
			0,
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
	return t.pinnedAlbumHotkeys = Oe(n.pinnedAlbumHotkeys, t.pinnedAlbums, t.hotkeys, t.packOpeningHotkeys, t.hoverTooltipHotkeys, t.packHistoryHotkeys), t;
}
function jn(e) {
	let t = An(e);
	return t.hasHadHighlightPolicy || (t.highlightPolicies = [xn()]), t.hasHadHighlightPolicy = !0, t.salesPricingPolicies = bn(t.salesPricingPolicies, t.hasHadPricingPolicy), t.hasHadPricingPolicy ||= t.salesPricingPolicies.length > 0, t;
}
async function Mn() {
	return jn((await chrome.storage.local.get(Y))[Y]);
}
function Nn(e) {
	return navigator.locks.request(Y, e);
}
async function Pn(e) {
	let t = jn(e);
	return await chrome.storage.local.set({ [Y]: t }), t;
}
// src/pack-history-store.ts
function X(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
var Fn;
function In() {
	if (!Fn) {
		let e = indexedDB.open("kosmore.pack-history", 1);
		e.onupgradeneeded = () => {
			let t = e.result.createObjectStore("actions", { autoIncrement: !0 });
			t.createIndex("ids", "ids", { multiEntry: !0 }), t.createIndex("opening", "keys", {
				unique: !0,
				multiEntry: !0
			}), t.createIndex("timeline", [
				"owner",
				"state",
				"at"
			]);
		}, Fn = X(e).catch((e) => {
			throw Fn = void 0, e;
		});
	}
	return Fn;
}
async function Ln(e, t, n) {
	let r = e.index("opening"), i = e.index("timeline"), a = (e) => t + ":" + e, o = (e) => IDBKeyRange.bound([
		t,
		e,
		0
	], [
		t,
		e,
		2 ** 53 - 1
	]);
	async function s(t) {
		let n = await X(i.count(o(t))) - 500;
		if (!(n <= 0)) for (let r of await X(i.getAllKeys(o(t), n))) e.delete(r);
	}
	if (n.kind === "record") {
		let { action: i } = n, o = i.ids.map(a);
		return !(await Promise.all(o.map((e) => X(r.getKey(e))))).some((e) => e !== void 0) && (await X(e.add({
			...i,
			owner: t,
			keys: o,
			pending: i.ids,
			state: "pending"
		})), await s("pending"), !0);
	}
	if (n.kind === "complete") {
		let { ids: t, faces: i } = n, o = await X(r.getKey(a(t[0])));
		if (o === void 0) return !1;
		let c = await X(e.get(o));
		if (t.some((e) => !c.ids.includes(e))) return !1;
		let l = !1, u = t.flatMap((e) => c.cards.filter((t) => t.openingId === e));
		for (let [e, t] of u.entries()) {
			let n = i[e];
			n && t.subjectId === n.subjectId && (t.finishKnown === !1 && (t.variant = {
				veil: n.veil,
				fullArt: n.fullArt
			}, delete t.finishKnown, l = !0), t.variant.veil === n.veil && t.variant.fullArt === n.fullArt && (!t.name && n.name && (t.name = n.name, l = !0), !t.image && n.image && (t.image = n.image, l = !0), t.serial === void 0 && n.serial !== void 0 && (t.serial = n.serial, l = !0)));
		}
		let d = c.pending.filter((e) => !t.includes(e));
		return !l && d.length === c.pending.length ? !1 : (c.pending = d, d.length || (c.state = "complete"), await X(e.put(c, o)), d.length || await s("complete"), !d.length);
	}
	let c = await X(i.count(o("complete"))), l = Math.max(0, Math.min(n.index, c - 1));
	if (!c) return {
		count: c,
		index: l
	};
	let u = i.openCursor(o("complete"), "prev"), d = await X(u);
	if (l && d && (d.advance(l), d = await X(u)), !d) throw Error("Missing history entry.");
	let { at: f, batch: p, ids: m, cards: h } = d.value;
	return {
		count: c,
		index: l,
		action: {
			at: f,
			batch: p,
			ids: m,
			cards: h
		}
	};
}
async function Rn(e, t) {
	let n = (await In()).transaction("actions", t.kind === "read" ? "readonly" : "readwrite"), r = new Promise((e, t) => {
		n.oncomplete = () => e(), n.onabort = () => t(n.error ?? Error("Pack History was interrupted."));
	}), [i] = await Promise.all([Ln(n.objectStore("actions"), e, t), r]);
	return i;
}
function zn() {
	chrome.runtime.onMessage.addListener((e, t, n) => !["packHistory", "packHistoryMatch"].includes(e?.op) || t.id !== chrome.runtime.id || !t.tab || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") ? !1 : e.op === "packHistoryMatch" ? (In().then((t) => X(t.transaction("actions").objectStore("actions").index("ids").getKey(e.id))).then((e) => n(e !== void 0), () => n(!1)), !0) : typeof e.owner != "string" || !/^[a-z0-9_]{1,24}$/.test(e.owner) ? !1 : (Rn(e.owner, e.request).then((e) => n({
		ok: !0,
		data: e
	}), (e) => n({
		ok: !1,
		error: i(e)
	})), !0));
}
// src/shared/listing-cache.ts
var Bn = "kosmore.myListingPrices", Vn = "kosmore.listingHistory.", Hn = (e) => e > 0 && Date.now() - e < 3e5, Un = (e, t) => q.every((n) => e.counts[n] >= e.totals[n] || e.limits[n] >= t[n]), Wn = () => new DOMException("Listing lookup canceled.", "AbortError");
function Gn(e, t) {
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
var Kn = class {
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
			let i = Mt(e), a = (await this.local.get(i))[i];
			if (!a && !t.length && !r?.auctionIds.length) return;
			let o = new Set(t.filter((e) => !e.subjectId || !e.finish || e.numberOne === void 0).map((e) => e.auctionId)), s = [...n];
			if (o.size) {
				for (let [e, t] of Object.entries(a?.copies ?? {})) for (let n of t.auctionIds) if (o.has(n)) {
					let r = t.finishes?.[n];
					s.push({
						id: n,
						subjectId: e,
						...r && {
							finish: Xe(r),
							...Ye(r) && { numberOne: !0 }
						}
					});
				}
			}
			let c = Ft(a?.changes ?? {}, t, s), l = new Set(Object.values(c).map((e) => e.subjectId)), u = { ...a?.copies };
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
		if (r && At(r.latest) && r.latest.subjectId === n) {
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
			wt(e?.listing) && e.listing.subjectId === n && i.listings.push(this.serverRow(e.listing));
		}
		return i;
	}
	async readTracked(e, t) {
		let n = t.map((t) => this.key(e, t)), r = await this.local.get(n), i = n.some((e) => r[e] === void 0) ? await (this.legacyIndex ??= this.local.get(Bn).then((e) => e[Bn]).catch(() => {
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
	serverRow({ id: e, startPrice: t, endsAt: n, finish: r, numberOne: i, state: a, copyId: o, group: s }) {
		return {
			id: e,
			startPrice: t,
			endsAt: n,
			finish: r,
			...i !== void 0 && { numberOne: i },
			state: a,
			copyId: o,
			group: s
		};
	}
	async attachMetadata(e, t, n, r) {
		return this.write(async () => {
			r.throwIfAborted();
			let [i] = await this.readTracked(e, [t]), a = !1, o = i.listings.map((e) => {
				let t = n.get(e.id.toLowerCase()), r = t ? Ct(e, t) : e;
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
				for (let { id: e, startPrice: r, submittedAt: i, copyId: a, finish: c, numberOne: l } of n.get(o)) {
					let n = s.findIndex((t) => t.id === e);
					if (n >= 0) {
						s[n] = {
							...s[n],
							...c && !s[n].finish && { finish: c },
							...l !== void 0 && s[n].numberOne === void 0 && { numberOne: l },
							submittedAt: s[n].submittedAt ?? i,
							copyId: s[n].copyId ?? a
						};
						continue;
					}
					let o = i > (s[0]?.submittedAt ?? t.checkedAt), u = s.findIndex((e) => e.submittedAt !== void 0 && e.submittedAt < i);
					s.splice(o ? 0 : u > 0 ? u : s.length, 0, {
						id: e,
						startPrice: r,
						submittedAt: i,
						copyId: a,
						...c && { finish: c },
						...l !== void 0 && { numberOne: l }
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
				let a = o[i], l = t.get(c).map((e) => this.serverRow(e)), u = Gn(a.listings, l), d = a.listings[0], f = !d || l.some((e) => e.id === d.id) && n >= (d.submittedAt ?? a.checkedAt), p = f ? l[0]?.id ?? d?.id : d.id, m = u.findIndex((e) => e.id === p);
				m > 0 && u.unshift(...u.splice(m, 1)), s[this.key(e, c)] = this.saveState(a, u, r, f ? Math.max(n, a.checkedAt) : a.checkedAt);
			}
			i.throwIfAborted(), await this.local.set(s);
		});
	}
	async history(e, t, n, r, i, a) {
		let o = Date.now(), s = await this.batch(e);
		i.throwIfAborted();
		let c = n === "refresh", l = s && Hn(s.fetchedAt) ? s : void 0, u = c ? {
			selling: 180,
			sold: 180,
			unsold: 180
		} : a ?? (l ? Ot(l) : vt()), d = await this.ensure(e, u, r, i, c || !!s && !l);
		if (c && q.some((e) => d.counts[e] < Math.min(d.totals[e], 180))) throw Error("Your listing history stopped before the newest auctions were returned.");
		let f = /* @__PURE__ */ new Map(), p = Dt(d) && (!c || d.listings.length <= 180);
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
			let t = Vn + e, n = await this.session.get(t);
			Tt(n[t]) && await this.session.set({ [t]: {
				...n[t],
				fetchedAt: 0
			} });
		});
	}
	async saveBatch(e, t, n) {
		await this.write(async () => {
			if (this.epochs.get(e) !== n) return;
			let r = await this.session.get(null), i = Vn + e, a = Object.keys(r).filter((e) => e.startsWith(Vn)), o = JSON.stringify(t).length * 2;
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
		let t = Vn + e, n = (await this.session.get(t))[t];
		return Tt(n) ? n : void 0;
	}
	async ensure(e, t, n, r, i = !1) {
		for (r.throwIfAborted(), this.epochs.has(e) || this.epochs.set(e, 0);;) {
			let a = this.epochs.get(e);
			if (!i) {
				let n = await this.batch(e);
				if (r.throwIfAborted(), n && Hn(n.fetchedAt) && Un(n, t)) return n;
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
					if (!i || !Tt(i)) throw Error("Your listing history is unavailable.");
					n.controller.signal.throwIfAborted(), i = {
						...i,
						startedAt: t
					};
					let o = await this.batch(e);
					if (o && i.fetchedAt <= o.fetchedAt && (i = {
						...i,
						fetchedAt: o.fetchedAt + 1
					}), o && Hn(o.fetchedAt)) {
						for (let e of q) if (n.limits[e] > o.limits[e] && i.counts[e] <= o.counts[e] && i.counts[e] < i.totals[e]) throw Error("Your listing history stopped before all auctions were returned.");
					}
					return await this.saveBatch(e, i, a), i;
				});
				let r = () => {
					this.pending.get(e) === n && this.pending.delete(e);
				};
				n.promise.then(r, r);
			} else if (!o.started) for (let e of q) o.limits[e] = Math.max(o.limits[e], t[e]);
			let s = await this.consume(o, n, r);
			if (r.throwIfAborted(), Un(s, t)) return s;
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
				o() && i(Wn());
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
function qn(e) {
	let t = new Kn(chrome.storage.local, chrome.storage.session), n = Promise.resolve();
	chrome.runtime.onMessage.addListener((r, a, o) => a.id !== chrome.runtime.id || a.tab?.id === void 0 || a.frameId !== 0 || !a.url?.startsWith("https://kosmora.io/") || !zt(r) || r.op !== "listingCache" && r.op !== "listingSavedPrice" && r.op !== "listingAccountVerified" && r.op !== "listingRecord" && r.op !== "listingCopiesObserved" && r.op !== "listingObserved" ? !1 : ((async () => {
		let { accountKey: i, subjectId: a } = r;
		if (r.op === "listingCopiesObserved") return await t.updateSaleStatus(i, [], [], {
			subjectId: a,
			...r.copies
		}), null;
		if (r.op === "listingAccountVerified") return e.importVerified(i);
		if (r.op === "listingSavedPrice") return e.latest(i, a, r.market);
		if (r.op === "listingCache") return t.tracked(i, a);
		let o = /* @__PURE__ */ new Set(), s = n.then(async () => {
			if (r.op === "listingRecord") {
				let n = r.changes ?? [], a = await e.knownSubjects(i, n).catch(() => []), s = n.length ? await t.updateSaleStatus(i, n, a) : void 0, c = r.records.map((e) => {
					let t = s?.[e.id];
					if (!t || t.subjectId !== e.subjectId || t.copyId && e.copyId && t.copyId !== e.copyId || t.finish && e.finish && t.finish !== e.finish) return e;
					let n = e.finish ?? t.finish;
					return {
						...e,
						finish: n,
						numberOne: n === "fullart" ? void 0 : e.numberOne ?? t.numberOne
					};
				}), l = [];
				for (let { auctionId: e, submittedAt: t, copyId: n, startPrice: i } of r.receipts ?? []) {
					let r = {
						id: e,
						subjectId: s?.[e]?.subjectId,
						finish: s?.[e]?.finish,
						numberOne: s?.[e]?.numberOne,
						submittedAt: t,
						copyId: n ?? s?.[e]?.copyId,
						startPrice: i
					};
					At(r) ? c.push(r) : l.push({
						auctionId: e,
						submittedAt: t
					});
				}
				if (!c.length && !l.length) return null;
				for (let e of c) o.add(e.subjectId);
				await e.record(i, c, l), await t.record(i, c);
			} else if (r.op === "listingObserved") {
				if (await t.updateSaleStatus(i, [], r.rows), r.saveHistory === !1) return null;
				let n = await e.observe(i, r.rows);
				n.length && await t.record(i, n), await t.observe(i, r.rows);
				for (let e of r.rows) o.add(e.subjectId);
			}
		});
		if (n = s.then(() => {}, () => {}), await s === null) return null;
		let c = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		return await Promise.allSettled(c.flatMap((e) => e.id === void 0 ? [] : [chrome.tabs.sendMessage(e.id, {
			requestId: crypto.randomUUID(),
			op: "listingCacheChanged",
			ids: o.size ? [...o] : void 0,
			accountKey: i
		}, { frameId: 0 })])), null;
	})().then((e) => o({
		requestId: r.requestId,
		ok: !0,
		data: e
	}), (e) => o({
		requestId: r.requestId,
		ok: !1,
		error: i(e)
	})), !0));
}
// src/shared/focus-data.ts
function Jn() {
	return (/* @__PURE__ */ new Date(Date.now() - 864e5)).toISOString().slice(0, 10);
}
function Yn(e) {
	let t = () => {
		throw Error("Family catalog incomplete. Recommendations are unavailable.");
	};
	(e?.schemaVersion !== 1 || (e.scope === "drawn-quests" ? e.complete !== !1 : e.scope != null || e.complete !== !0) || !e.coverage || !e.generatedAt || !Number.isFinite(Date.parse(e.generatedAt)) || !e.revision || !Array.isArray(e.families) || !e.families.length || !Array.isArray(e.subjects) || !e.subjects.length) && t();
	let n = /* @__PURE__ */ new Set(), r = /* @__PURE__ */ new Set();
	for (let r of e.families) typeof r.id == "string" && r.id && !n.has(r.id) && typeof r.focusable == "boolean" && r.name?.trim() || t(), n.add(r.id);
	let i = /* @__PURE__ */ new Map();
	for (let a of e.subjects) /^[1-9]\d{0,17}$/.test(a.id) && !r.has(a.id) && typeof a.id == "string" && a.rarity?.trim() && a.name?.trim() && Array.isArray(a.quests) && (e.scope !== "drawn-quests" || a.quests.length) && Array.isArray(a.families) && new Set(a.families).size === a.families.length && new Set(a.quests).size === a.quests.length && !a.quests.some((e) => !e?.trim()) && !a.families.some((e) => !n.has(e)) || t(), r.add(a.id), i.set(a.rarity, (i.get(a.rarity) ?? 0) + 1);
	return (Object.keys(e.coverage ?? {}).length !== i.size || [...i].some(([t, n]) => e.coverage?.[t] !== n)) && t(), e;
}
function Xn(e) {
	if (e?.schemaVersion !== 1 || e.plainSalesOnly !== !0 || !e.revision || e.reportDate !== Jn() || !e.prices) throw Error("Yesterday’s plain sale report is pending.");
	for (let [t, n] of Object.entries(e.prices)) if (!/^[1-9]\d{0,17}$/.test(t) || !Number.isSafeInteger(n.sales) || n.sales < 0 || !Number.isFinite(n.volume) || n.volume < 0 || n.sourceDate !== e.reportDate || typeof n.estimated != "boolean") throw Error("Invalid daily price report.");
	if (e.familyPools != null) {
		if (!Array.isArray(e.familyPools)) throw Error("Invalid daily family counts.");
		let t = /* @__PURE__ */ new Set();
		for (let n of e.familyPools) {
			if (typeof n?.familyId != "string" || !n.familyId.trim() || typeof n.rarity != "string" || !n.rarity.trim() || !Number.isSafeInteger(n.total) || !Array.isArray(n.questIds) || !n.questIds.length || n.questIds.length > n.total || new Set(n.questIds).size !== n.questIds.length || n.questIds.some((t) => typeof t != "string" || !Object.hasOwn(e.prices, t))) throw Error("Invalid daily family counts.");
			let r = JSON.stringify([n.rarity, n.familyId]);
			if (t.has(r)) throw Error("Duplicate family in daily price report.");
			t.add(r);
		}
	}
	return e;
}
// src/shared/transfer-receipt.ts
function Zn(e) {
	if (!e || typeof e != "object") return;
	let t = e, n = J(t.id);
	if (!n || t.state !== "completed" || typeof t.handle != "string" || !/^\w{1,24}$/.test(t.handle)) return;
	let r = /* @__PURE__ */ new Set(), i = (e) => {
		if (!Array.isArray(e) || e.length > 500) return;
		let t = [];
		for (let n of e) {
			let e = J(n?.instanceId ?? n?.copyId), i = String(n?.subjectId);
			if (!e || !K(i) || r.has(e) || typeof n.veil != "boolean" || typeof n.fullArt != "boolean") return;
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
function Qn(e, t, n = 0, r) {
	let i = t?.finish === e ? t : void 0, a = r?.history.finish === e ? r.history : void 0;
	if (!i) return a;
	if (!a) return i;
	let o = r.at >= n ? a : i, s = o === i ? a : i;
	if (o.days !== s.days || !!o.numberOne != !!s.numberOne) return o;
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
function $n(e, t) {
	if (!t) return e;
	let n = Qn(e.history.finish, t.history, t.at, e);
	return {
		at: Math.max(t.at, e.at),
		history: n
	};
}
// src/shared/finish-ownership.ts
function er(t, n, r) {
	let i = {};
	for (let a of e) {
		let e = t[a];
		(e !== void 0 || r) && (i[a] = {
			quantity: e ?? 0,
			at: n,
			exact: r
		});
	}
	return i;
}
function tr(e, t) {
	let n = {}, r = !0;
	for (let t of e) {
		if (t.finishKnown === !1) {
			r = !1;
			continue;
		}
		let e = V(t.variant);
		n[e] = (n[e] ?? 0) + 1;
	}
	return er(n, t, r);
}
function nr(t, n) {
	let r = t;
	for (let i of e) {
		let e = n[i], a = t?.[i];
		!e || a && (a.at > e.at || !e.exact && a.quantity >= e.quantity || a.at === e.at && a.quantity === e.quantity && a.exact === e.exact) || (r === t && (r = { ...t }), r[i] = e);
	}
	return r;
}
function rr(t, n, r, i, a) {
	let o = {}, s = a.filter((e) => !e).length;
	for (let c of e) {
		let e = t?.[c];
		if (e && e.at > n) {
			o[c] = e;
			continue;
		}
		let l = i.filter((e) => e && V(e) === c).length, u = a.filter((e) => e && V(e) === c).length, d = !!e?.exact && !r && !s && !i.includes(void 0) && e.quantity >= u, f = l + (r ? 0 : Math.max(0, (e?.quantity ?? 0) - u - s));
		(f || d) && (o[c] = {
			at: n,
			quantity: f,
			exact: d
		});
	}
	return o;
}
// src/shared/pricing-card.ts
var ir = [
	"Serial",
	"State",
	"IsInTrade",
	"IsAlbumLocked",
	"IsExclusive",
	"AcquiredAt"
], ar = [
	...ir,
	"OwnedCopyCount",
	"Interest",
	"HasInterest",
	"Readership"
], or = [
	"LowestListed",
	"ActiveListingCount",
	"HasActiveListings",
	"LowestListingBids"
];
function sr(e, t) {
	let n = 0, r;
	for (let i of e) if (!/cancel/i.test(i.state ?? "")) {
		if (i.group !== "unsold") break;
		if (r ??= i.startPrice, ++n >= t) return r;
	}
}
// src/shared/observed-copies.ts
function cr(e, t) {
	let n = (t) => t.subjectId === e.subjectId && t.finishKnown !== !1 && e.variant && V(e.variant) === V(t.variant), r = e.entryIndex;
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
function lr(e, t, n, r, i = [], a = []) {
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
var ur = "kosmore.pricing-collection", dr = 864e5, fr;
function Z() {
	return fr ??= new Promise((e, t) => {
		let n = indexedDB.open(ur, 5);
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
				t.close(), fr = void 0;
			}, t.onclose = () => {
				fr = void 0;
			}, e(t), pr(t).catch(() => {});
		}, n.onerror = () => t(n.error);
	}).catch((e) => {
		throw fr = void 0, e;
	});
}
async function pr(e) {
	let t = "kosmore.observations.pruned", n = Date.now();
	if (Number((await chrome.storage.local.get(t))[t] ?? 0) > n - dr) return;
	let r = n - 90 * dr;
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
function mr(e) {
	return !e || typeof e != "object" || !("items" in e) || !Array.isArray(e.items) ? [] : e.items.flatMap((e) => {
		let t = e?.card, n = Number.isSafeInteger(t?.subjectId) ? String(t.subjectId) : t?.subjectId;
		if (!t || !K(n) || !(Number(e.quantity ?? e.available) > 0 || e.oneCopy === !0)) return [];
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
				copyId: J(e.copy),
				serial: Number.isSafeInteger(e.serial) ? e.serial : void 0,
				numberOne: typeof e.numberOne == "boolean" ? e.numberOne : typeof t.numberOne == "boolean" ? t.numberOne : Number.isSafeInteger(e.serial) ? e.serial === 1 : void 0
			},
			quantity: Number.isSafeInteger(e.quantity) && e.quantity >= 1 ? e.quantity : 1
		}];
	});
}
function hr(e, t) {
	if (e?.stacks) return e.stacks;
	let n = t?.native, r = n && n.copiesKnown !== !1 ? tr(n.copies, t.at) : void 0;
	if (!e?.ownership || t && t.at > e.at) return r;
	let { finishes: i, minimum: a, exact: o, ids: s } = e.ownership;
	if (!i) return e.source === "fusion" ? {} : r;
	let c = !!(o || s) && Object.values(i).reduce((e, t) => e + t, 0) === a;
	return nr(r, er(i, e.at, c));
}
function gr(e, t, n) {
	let r = e.get([
		t.account,
		t.subject,
		t.key
	]);
	r.onsuccess = () => {
		let i = r.result;
		if (t.ownership) {
			let r = hr(i), a = nr(r, t.stacks ?? {}), o = () => {
				if (!i) return;
				let o = Math.max(i.latestGridAt ?? -1, t.at);
				a !== r && n.add(t.subject), (a !== r || o > (i.latestGridAt ?? i.at)) && e.put({
					...i,
					stacks: a,
					latestGridAt: o
				});
			};
			if ((i?.latestGridAt ?? -1) > t.at || (t.source === "collection grid" || t.source === "collection badge") && !t.ownership.exact && i?.ownership && t.ownership.minimum <= i.ownership.minimum || (i?.ownership?.base?.at ?? i?.at ?? -1) > t.at || i?.ownership?.ids && t.ownership.exact && !t.ownership.ids && i.ownership.minimum === t.ownership.minimum && i.at === t.at) return o();
			let s = lr(i?.ownership, i?.at ?? -1, t.at, t.ownership);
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
async function _r(e, t, n, r, i = !1, a) {
	let o = [];
	if (n) {
		let n = lt(r), i = {};
		for (let e of n.copies) {
			if (e.finishKnown === !1) continue;
			let t = V(e.variant);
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
			stacks: tr(n.copies, t),
			source: "collection detail",
			ownership: {
				minimum: n.copies.length,
				finishes: i,
				ids: n.copies.map((e) => e.id.toLowerCase())
			}
		});
	} else {
		let n = /* @__PURE__ */ new Map();
		for (let { target: s, quantity: c } of mr(r)) {
			if (!a) {
				let e = n.get(s.subjectId) ?? {
					quantity: 0,
					copies: /* @__PURE__ */ new Set(),
					finishes: /* @__PURE__ */ new Map()
				};
				if (e.quantity = Math.max(e.quantity, c), s.variant) {
					let t = V(s.variant);
					e.finishes.set(t, Math.max(e.finishes.get(t) ?? 0, c));
				}
				s.copyId && e.copies.add(s.copyId), n.set(s.subjectId, e);
			}
			o.push({
				account: e,
				at: t,
				subject: s.subjectId,
				source: i ? "collection badge" : "collection grid",
				key: s.copyId ?? "group:" + (s.variant ? V(s.variant) : "unknown"),
				target: s
			});
		}
		if (a) for (let n of a) {
			let { subject: r, at: a, minimum: s, finishes: c, exact: l, ids: u } = n;
			!K(r) || !Number.isSafeInteger(a) || a > t || !Number.isSafeInteger(s) || s < 1 || o.push({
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
			stacks: er(Object.fromEntries(c), t, !1),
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
		for (let e of o) gr(r, e, s);
		n.oncomplete = () => e(), n.onabort = () => t(n.error);
	}), [...s];
}
async function vr(e, t, n) {
	let r = t.sales, i = !1, a = await Z();
	return await new Promise((o, s) => {
		let c = a.transaction(["marketSales", "markets"], "readwrite"), l = c.objectStore("markets"), u = [e, t.finish], d = l.get(u);
		d.onsuccess = () => {
			let e = $n({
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
async function yr(e) {
	let t = await Z();
	return new Promise((n, r) => {
		let i = t.transaction("marketSales").objectStore("marketSales").get(e);
		i.onsuccess = () => n(i.result ?? []), i.onerror = () => r(i.error);
	});
}
async function br(e, t) {
	let n = await Z();
	return new Promise((r, i) => {
		let a = n.transaction(e).objectStore(e).get(t);
		a.onsuccess = () => r(a.result), a.onerror = () => i(a.error);
	});
}
async function xr(e) {
	let t = (await Z()).transaction("markets").objectStore("markets");
	return Promise.all(e.map((e) => new Promise((n, r) => {
		let i = t.getAll(IDBKeyRange.bound([e], [e, []]), 3);
		i.onsuccess = () => n(i.result), i.onerror = () => r(i.error);
	})));
}
function Sr(e, t) {
	return br("markets", [e, t]);
}
function Cr(e, t, n) {
	return br("observed", [
		e,
		t,
		n
	]);
}
function wr(e, t) {
	return br("openings", [e, t.toLowerCase()]);
}
async function Tr(e, t, n) {
	let r = dt(t);
	if (!r.length) return [];
	let i = [e, r[0].openingId.toLowerCase()], a = await Z();
	return new Promise((o, s) => {
		let c = a.transaction(["openings", "observed"], "readwrite"), l = c.objectStore("openings"), u = l.get(i), d = /* @__PURE__ */ new Set();
		u.onsuccess = () => {
			if (!(u.result?.cards?.length && (u.result.completed || u.result.cards.length >= r.length))) {
				l.put({
					at: n,
					cards: r,
					completed: H(t).state === "presentation_complete"
				}, i);
				for (let t of r) {
					d.add(t.subjectId);
					let r = t.instanceId.toLowerCase();
					gr(c.objectStore("observed"), {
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
function Er(e, t) {
	if (!e || typeof e != "object") return;
	let n = H(e), r = n.card && typeof n.card == "object" ? H(n.card) : n, i = String(n.subjectId ?? r.subjectId ?? "");
	if (!K(i)) return;
	let a = n.veil ?? r.veil;
	return {
		subjectId: i,
		name: typeof r.name == "string" ? r.name : "Card " + i,
		rarity: typeof r.rarity == "string" ? r.rarity : void 0,
		copyId: J(n.instanceId ?? n.copyId ?? n.copy),
		variant: t || typeof a == "boolean" || r.fullArt === !0 ? {
			veil: a === !0,
			fullArt: r.fullArt === !0
		} : void 0,
		serial: typeof n.serial == "number" && Number.isSafeInteger(n.serial) ? n.serial : void 0
	};
}
function Dr(e, t) {
	return br("albums", [e, t]);
}
function Or(e, t) {
	let n = "", r = 0, i = /* @__PURE__ */ new Set(), a = [];
	for (; n !== null && !i.has(n);) {
		let o = e?.["p:" + n];
		if (!o || o.at < r) break;
		i.add(n), r = o.at;
		for (let { target: e } of o.items) e.subjectId === t.subjectId && e.variant && t.variant && V(e.variant) === V(t.variant) && a.push(e);
		n = o.next;
	}
	return a.length === 1 ? a[0] : void 0;
}
async function kr(e, t, n, r) {
	let i = H(r);
	if (i.owner !== void 0 && String(i.owner).toLowerCase() !== e || !Array.isArray(i.items) || typeof i.cursor != "string" || i.next !== null && typeof i.next != "string") return [];
	let a = i.cursor, o = {
		at: n,
		next: i.next,
		items: i.items.flatMap((e, t) => {
			let n = Er(e, !0);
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
				for (let { target: t } of o.items) c.add(t.subjectId), t.copyId && gr(l.objectStore("observed"), {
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
async function Ar(e, t, n, r) {
	let i = H(n);
	if (!Array.isArray(i.cards) || !Array.isArray(i.consumed)) return [];
	let a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Set(), s = i.inputsComplete !== !0;
	for (let [e, t] of [[i.cards, !0], [i.consumed, !1]]) for (let n of e) {
		let e = Er(n, !1);
		if (!e) {
			let e = !t && J(typeof n == "string" ? n : n?.instanceId ?? n?.copyId ?? n?.copy);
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
					for (let r of i) r.copyId && (v.push(r.copyId), gr(u, {
						account: e,
						subject: n,
						key: r.copyId,
						at: t,
						source: "fusion",
						removed: !0
					}, l));
					for (let i of r) i.copyId && (_.push(i.copyId), gr(u, {
						account: e,
						subject: n,
						key: i.copyId,
						at: t,
						source: "fusion",
						target: i
					}, l));
					if (t < (a?.ownership?.base?.at ?? p)) return;
					let y = lr(h, p, t, g ? { minimum: +!!r.length } : void 0, _, v);
					u.put({
						account: e,
						subject: n,
						key: "ownership",
						at: Math.max(p, t),
						source: "fusion",
						stacks: rr(hr(a, f), t, g, r.filter((e) => !e.copyId || !h?.ids?.includes(e.copyId)).map((e) => e.variant), i.filter((e) => !e.copyId || !h?.ids || h.ids.includes(e.copyId)).map((e) => {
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
var jr = /* @__PURE__ */ new Map(), Mr;
function Nr(e, t) {
	if (!t.length) return;
	let n = jr.get(e) ?? /* @__PURE__ */ new Set();
	t.forEach((e) => n.add(e)), jr.set(e, n), Mr ??= setTimeout(() => {
		Mr = void 0;
		let e = [...jr];
		jr.clear();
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
function Pr(e, t) {
	let n = e?.native, r = t?.ownership;
	if (!e || !n || !t || t.at <= e.at || !r?.exact) return n;
	let i = r.ids && new Set(r.ids), a = {};
	for (let e of n.copies) {
		if (e.finishKnown === !1) continue;
		let t = V(e.variant);
		a[t] = (a[t] ?? 0) + 1;
	}
	let o = n.copies.filter((e) => {
		if (i) return i.has(e.id.toLowerCase());
		if (e.finishKnown === !1) return n.copies.length <= r.minimum;
		let t = V(e.variant);
		return (a[t] ?? 0) <= (r.finishes?.[t] ?? 0);
	});
	return o.length === n.copies.length && o.length === r.minimum ? n : {
		...n,
		copies: o,
		copiesKnown: !1
	};
}
function Fr(e, t, n, r) {
	let i = e.toLowerCase(), a = n?.ownership, o = a?.changes?.[i], s = t?.at ?? -1, c = a?.base?.at ?? n?.at ?? -1, l = r?.fieldSources?.copyId ?? r?.source, u = r?.fieldTimes?.copyId ?? r?.at ?? -1;
	if (r && u >= Math.max(c, s, o?.at ?? -1)) {
		if (r.removed) return !1;
		if (l === "collection grid" || l === "collection badge") return r.target?.copyId?.toLowerCase() === i;
	}
	return o && o.at >= s ? o.owned : a?.ids && c >= s ? a.ids.includes(i) : n?.source === "fusion" && c > s && !a?.base?.ids ? !1 : Pr(t, n)?.copies.some((e) => e.id.toLowerCase() === i) ?? !1;
}
async function Ir(e, t) {
	let [n, r, i, a] = await Promise.all([
		Cr(e, t.subjectId, "details"),
		Cr(e, t.subjectId, "ownership"),
		t.albumId ? Dr(e, t.albumId) : void 0,
		Promise.all((t.openingIds ?? []).map((t) => wr(e, t)))
	]), o = cr(t, a), s = t.copyId ?? Or(i, t)?.copyId ?? o?.card.instanceId, c = r?.ownership, l = n?.at ?? -1, u = c?.ids && r.at >= l ? new Set(c.ids) : void 0, d = /* @__PURE__ */ new Map(), f = Pr(n, r);
	for (let e of f?.copies ?? []) {
		let t = e.id.toLowerCase();
		(!u || u.has(t)) && d.set(t, e);
	}
	let p = new Set(u ? [...u].filter((e) => !d.has(e)) : []);
	for (let [e, t] of Object.entries(c?.changes ?? {})) t.at < l || (t.owned ? p.add(e) : d.delete(e));
	s && p.add(s.toLowerCase());
	let m = Math.max(l, r?.at ?? -1);
	await Promise.all([...p].map(async (n) => {
		let i = await Cr(e, t.subjectId, n);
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
async function Lr(e, t, n, r) {
	if (n === "fusion") return Ar(e, t, r);
	if (n === "sale" && wt(r) && r.copyId && r.state === "sold" && r.group === "sold" && Date.parse(r.endsAt) <= t) return Ar(e, Date.parse(r.endsAt), {
		cards: [],
		consumed: [{
			subjectId: r.subjectId,
			copyId: r.copyId,
			veil: r.finish === "veil",
			fullArt: r.finish === "fullart"
		}],
		inputsComplete: !0
	}, "sale:" + r.id);
	let i = n === "transfer" ? Zn(r) : void 0;
	return i && i.handle === e ? Ar(e, t, {
		cards: i.received,
		consumed: i.sent,
		inputsComplete: !0
	}, "transfer:" + i.id) : [];
}
async function Rr(e, t, n, r) {
	let i = dt(t);
	if (!i.length || new Set(i.map((e) => e.slot)).size !== i.length || new Set(i.map((e) => e.instanceId.toLowerCase())).size !== i.length) return [];
	let a = await Tr(e, t, n);
	if (!r || H(t).state !== "presentation_complete") return a;
	let o = await Ar(e, n, {
		cards: H(t).cards,
		consumed: [],
		inputsComplete: !0
	}, "opening:" + i[0].openingId.toLowerCase());
	return [.../* @__PURE__ */ new Set([...o, ...a])];
}
function zr() {
	chrome.runtime.onMessage.addListener((e, t, n) => t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") ? !1 : e?.op === "tooltipObservation" && /^[a-z0-9_]{1,24}$/.test(e.account) && K(e.target?.subjectId) ? (Ir(e.account, e.target).then(n, () => n(null)), !0) : e?.op === "cachedOpening" && /^[a-z0-9_]{1,24}$/.test(e.account) && J(e.id) ? (wr(e.account, e.id).then(n, () => n(null)), !0) : e?.op === "marketSamples" && K(e.id) ? (xr([e.id]).then(([e]) => n(e), () => n([])), !0) : e?.op === "cachedMarketSales" && K(e.id) ? (yr(e.id).then(n, () => n([])), !0) : e?.op === "marketSalesObserved" && K(e.id) && jt(e.finish) && Number.isSafeInteger(e.at) && e.at <= Date.now() ? (Promise.resolve().then(() => vr(e.id, ut(e.raw, e.finish), e.at)).then((t) => {
		t && Nr("", [e.id]), n(!0);
	}, () => n(!1)), !0) : e?.op !== "cardResponseObserved" && e?.op !== "pricingCollectionObserved" && e?.op !== "pricingOpeningObserved" || !/^[a-z0-9_]{1,24}$/.test(e.account) || !Number.isSafeInteger(e.at) || e.at > Date.now() ? !1 : ((e.op === "cardResponseObserved" ? e.source === "album" && J(e.album) ? kr(e.account, e.album.toLowerCase(), e.at, e.raw) : Lr(e.account, e.at, e.source, e.raw) : e.op === "pricingOpeningObserved" ? Rr(e.account, e.raw, e.at, e.acquired === !0) : _r(e.account, e.at, e.detail, e.raw, e.displayed === !0, e.counts)).then((t) => {
		Nr(e.account, t), n(!0);
	}, () => n(!1)), !0));
}
// src/shared/retry-delay.ts
function Br(e, t, n = 15e3) {
	let r = e?.trim(), i = r && /^\d+(?:\.\d+)?$/.test(r) ? Number(r) * 1e3 : r ? Date.parse(r) - Date.now() : NaN;
	return Number.isFinite(i) && i > 0 ? Math.max(1e3, i) : typeof t == "number" && Number.isFinite(t) && t > 0 ? Math.max(1e3, t * 1e3) : n;
}
// src/market-report-sync.ts
var Vr = () => ({
	activated: !1,
	due: 0,
	yesterday: Kt(),
	missing: [],
	pending: !1,
	entries: {}
}), Hr = () => ({
	active: !1,
	message: "",
	count: 0,
	saved: 0,
	bytes: 0,
	pending: !1
}), Ur = "kosmore.market-reports", Wr;
function Gr() {
	return Wr ??= new Promise((e, t) => {
		let n = indexedDB.open("kosmore-market-reports", 1);
		n.onupgradeneeded = () => {
			n.result.createObjectStore("reports"), n.result.createObjectStore("index");
		}, n.onsuccess = () => e(n.result), n.onerror = () => {
			Wr = void 0, t(n.error);
		};
	});
}
async function Kr(e, t) {
	let n = await Gr();
	return new Promise((r, i) => {
		let a = n.transaction(e).objectStore(e).get(t);
		a.onsuccess = () => r(a.result), a.onerror = () => i(a.error);
	});
}
async function qr(e, t) {
	let n = await Gr();
	return new Promise((r, i) => {
		let a = n.transaction(["index", "reports"], "readwrite"), o = a.objectStore("index"), s = o.get(e), c;
		s.onsuccess = () => {
			c = s.result ?? Vr();
			try {
				t(c, a.objectStore("reports")), o.put(c, e);
			} catch (e) {
				a.abort(), i(e);
			}
		}, a.oncomplete = () => r(c), a.onabort = () => i(a.error ?? /* @__PURE__ */ Error("Could not save report."));
	});
}
function Jr(e, t, n, r) {
	let i = Gt(Kt(), -r);
	for (let r of Object.keys(e.entries)) (r <= i || r > Kt()) && (delete e.entries[r], t.delete([n, r]));
}
var Yr = class {
	link;
	run;
	last;
	queue = Promise.resolve();
	constructor(e) {
		this.link = e;
	}
	install() {
		let e = () => void chrome.tabs.query({ url: "https://kosmora.io/*" }).then((e) => {
			if (e.length) return this.schedule("alarm");
		}).catch(() => {});
		chrome.alarms && (chrome.alarms.get(Ur).then((e) => {
			if (!e) return chrome.alarms.create(Ur, { periodInMinutes: 5 });
		}).catch(() => {}), chrome.alarms.onAlarm.addListener((t) => {
			t.name === Ur && e();
		})), chrome.storage.onChanged?.addListener((e, t) => {
			let n = e[Y];
			if (t !== "local" || !n) return;
			let r = n.oldValue, i = n.newValue;
			if ((r?.reportsEnabled ?? !0) === (i?.reportsEnabled ?? !0) && [
				"days",
				"automatic",
				"fill",
				"firstUse"
			].every((e) => (r?.reports?.[e] ?? Ut[e]) === (i?.reports?.[e] ?? Ut[e]))) return;
			this.stop();
			let a = (i?.reports?.days ?? 30) < (r?.reports?.days ?? 30);
			this.schedule(a ? "prune" : "settings").catch(() => {});
		});
	}
	stop() {
		this.run?.abort.abort(), this.run = void 0, this.last = void 0, this.notify();
	}
	schedule(e) {
		let t = this.queue.then(async () => {
			let t = await Mn(), n = await this.link();
			if (!n) return;
			let { scope: r } = n, i = t.reports;
			if (this.run && !this.run.abort.signal.aborted || e === "alarm" && !t.reportsEnabled || e === "alarm" && i.firstUse && !(await Kr("index", r))?.activated) return;
			let a = await qr(r, (n, a) => {
				Jr(n, a, r, i.days), e === "settings" && (n.due = 0), (e === "open" || e === "manual") && t.reportsEnabled && (n.activated = !0);
			});
			if (e === "prune" && this.notify(), n.signal.aborted || !t.reportsEnabled || e === "prune" || (a.retryAfter ?? 0) > Date.now() || i.firstUse && !a.activated || e !== "manual" && (!i.automatic && !i.fill || a.due > Date.now() && a.yesterday === Kt())) return;
			let o = {
				scope: r,
				abort: new AbortController(),
				progress: {
					...Hr(),
					active: !0,
					message: "Checking published reports…"
				}
			};
			this.run = o, (e === "alarm" || e === "settings") && this.notify(), this.sync(n, a, i, o.abort, o.progress, e === "manual").finally(() => {
				this.run === o && (this.last = o, this.notify(), this.run = void 0);
			});
		});
		return this.queue = t.catch(() => {}), t;
	}
	notify() {
		chrome.storage.local.set({ "kosmore.marketReportsChanged": Date.now() }).catch(() => {});
	}
	async handle(e, t) {
		(e === "reportOpen" || e === "reportRefresh") && await this.schedule(e === "reportOpen" ? "open" : "manual");
		let n = await this.link();
		if (!n) throw Error("Connect your account to KosMore Services in Settings to use market reports.");
		let { scope: r } = n;
		if (e === "reportClear" && (this.stop(), await qr(r, (e, t) => {
			for (let n of Object.keys(e.entries)) t.delete([r, n]);
			Object.assign(e, Vr(), { due: Date.now() + 3e5 });
		}), this.notify()), e === "reportDay") {
			if (!qt(t)) throw Error("Unknown report date.");
			let e = await Kr("reports", [r, t]);
			return n.signal.throwIfAborted(), e;
		}
		let i = await Kr("index", r) ?? Vr();
		n.signal.throwIfAborted();
		let a = this.run ?? this.last;
		return {
			scope: r,
			progress: a?.scope === r ? a.progress : {
				...Hr(),
				pending: i.pending,
				retry: i.retryAfter,
				message: (i.retryAfter ?? 0) > Date.now() && !i.pending ? "Waiting to retry." : ""
			},
			versions: Object.fromEntries(Object.entries(i.entries).map(([e, t]) => [e, t.stamp])),
			size: Object.values(i.entries).reduce((e, t) => e + t.size, 0),
			missing: i.missing,
			yesterday: i.yesterday
		};
	}
	async sync(e, t, n, r, i, a) {
		let { scope: o } = e, s = AbortSignal.any([e.signal, r.signal]), c, l = () => {
			clearTimeout(c), c = setTimeout(() => r.abort(/* @__PURE__ */ Error("Download stalled.")), 25e3);
		}, u = n.fill || a ? n.days : 1, d = [], f = Kt(), p = Object.entries(t.entries).filter(([e]) => e > Gt(f, -u)).map(([e, t]) => e + "=" + t.stamp).join(","), m = Date.now() + 36e5;
		try {
			l();
			let t = await e.read("/v1/market-reports" + (u > 1 ? "?days=" + u + (!n.automatic && !a ? "&historyOnly=true" : "") : ""), p, s);
			s.throwIfAborted();
			let r = t.headers.get("Retry-After"), c = t.headers.get("X-KosMore-Yesterday") || f, h = (t.headers.get("X-KosMore-Missing") ?? "").split(",").filter(qt);
			if (t.status === 503 && qt(c) && h.includes(c)) i.pending = !0;
			else if (t.status === 200 && t.body) await Qt(t.body, u, (e) => {
				c = e.yesterday, h = e.missing, i.pending = e.pending, i.count = e.count, d = e.dates, i.message = "Downloading " + d[0];
			}, async (e) => {
				s.throwIfAborted(), i.message = "Saving " + e.day;
				let t = new Blob([JSON.stringify(e)]).size, n = await Mn();
				if (!n.reportsEnabled || e.day <= Gt(Kt(), -n.reports.days)) throw Error("Report settings changed.");
				await qr(o, (n, r) => {
					s.throwIfAborted(), n.entries[e.day] = {
						stamp: e.published,
						size: t
					}, r.put(e, [o, e.day]);
				}), i.saved++, i.message = i.saved === i.count ? "Finishing…" : "Downloading " + d[i.saved];
			}, (e) => {
				l(), i.bytes += e;
			});
			else if (t.status !== 204) throw (r || t.status === 429) && (i.retry = Date.now() + Br(r, void 0, 6e4)), Error(t.status === 429 ? "Service limit reached." : "Reports unavailable (" + t.status + ").");
			if (!qt(c)) throw Error("Invalid report date.");
			i.pending && (m = Date.now() + Br(r, void 0, 3e5)), await qr(o, (e, t) => {
				s.throwIfAborted(), e.yesterday = c, e.pending = i.pending, e.missing = h, e.due = m, e.retryAfter = i.pending ? m : void 0;
				for (let n of h) n !== c && e.entries[n] && (delete e.entries[n], t.delete([o, n]));
				Jr(e, t, o, n.days);
			}), i.message = i.pending ? "Yesterday’s report is pending." : a ? "Reports up to date." : "", i.pending && (i.retry = m);
		} catch (t) {
			if (e.signal.aborted || r.signal.aborted && r.signal.reason?.name === "AbortError") return;
			i.failed = !0, i.message = t instanceof DOMException && t.name === "QuotaExceededError" ? "Storage full. Reduce report retention in Settings." : r.signal.aborted ? "Download stalled." : t instanceof Error ? t.message : "Report download interrupted.", d[i.saved] && (i.message = d[i.saved] + " · " + i.message), await qr(o, (t) => {
				e.signal.aborted || (t.retryAfter = i.retry, t.due = i.retry ?? Date.now() + 6e4);
			}).catch(() => {});
		} finally {
			clearTimeout(c), i.active = !1;
		}
	}
}, Xr = () => ({
	cursor: 0,
	uploaded: 0,
	erasedAt: 0
}), Zr = 2 ** 53 - 1, Q = (e) => "local:" + e;
function $(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
var Qr = class {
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
			let n = a.id.toLowerCase(), o = await $(e.index("auction").get([t, n]));
			if (o) {
				if (o.subjectId !== a.subjectId || o.startPrice !== a.startPrice || o.submittedAt !== a.submittedAt || o.copyId && a.copyId && o.copyId !== a.copyId || o.finish && a.finish && o.finish !== a.finish || o.numberOne !== void 0 && a.numberOne !== void 0 && o.numberOne !== a.numberOne) continue;
				let n = o.finish ?? a.finish, r = n === "fullart" ? void 0 : o.numberOne ?? a.numberOne;
				if (n === o.finish && r === o.numberOne) continue;
				if (t.startsWith("local:")) {
					await $(e.delete(o.seq));
					let t = {
						...o,
						finish: n,
						numberOne: r
					};
					delete t.seq, await $(e.add(t));
				} else await $(e.put({
					...o,
					finish: n,
					numberOne: r
				}));
			} else await $(e.add({
				id: n,
				subjectId: a.subjectId,
				startPrice: a.startPrice,
				...a.finish && { finish: a.finish },
				...a.numberOne !== void 0 && { numberOne: a.numberOne },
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
			for (let r of t) {
				let t = r.id.toLowerCase(), i = a?.get(t);
				if (!i && r.numberOne === void 0 && !r.finish) continue;
				let s = i ? void 0 : await $(n.index("auction").get([Q(e), t])), c = i ?? s?.submittedAt;
				!c || s && s.finish && (s.numberOne !== void 0 || r.numberOne === void 0) || (a?.delete(t), o.push({
					id: t,
					submittedAt: c,
					subjectId: r.subjectId,
					startPrice: r.startPrice,
					finish: r.finish,
					...r.finish !== "fullart" && r.numberOne !== void 0 && { numberOne: r.numberOne },
					copyId: r.copyId
				}));
			}
			return o.length && (await this.insert(n, Q(e), o), a && await $(r.put(a, i))), o;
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
			At(n) && i.push(n);
		}
		for (let [e, t] of Object.entries(n)) {
			if (!e.startsWith(r) || !t || typeof t != "object") continue;
			let n = e.slice(r.length);
			if ("latest" in t && a(n, t.latest), "listings" in t && Array.isArray(t.listings)) for (let e of t.listings) a(n, e);
		}
		let o = n[Bn];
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
						Zr
					]);
					o = (await $(r.index("copy").openCursor(e, "prev")))?.value;
				}
				if (o && o.submittedAt > a) {
					s.push({
						id: e,
						subjectId: o.subjectId,
						...o.finish && { finish: o.finish },
						...o.numberOne !== void 0 && { numberOne: o.numberOne },
						copyId: i ?? o.copyId
					});
					break;
				}
			}
			return s;
		});
	}
	async prices(e, t, n) {
		return await this.importVerified(e), this.transaction("readonly", async (r, i) => {
			let a = await $(i.get("cutoff:" + e)) ?? 0, o = [];
			for (let i of [Q(e), ...t ? [t] : []]) {
				let e = IDBKeyRange.bound([
					i,
					n,
					a + 1
				], [
					i,
					n,
					Zr,
					[]
				]), t = await $(r.index("latest").getAll(e));
				for (let e of t) o.push(e);
			}
			return nt(o);
		});
	}
	async latest(e, t, n, r) {
		let { latest: i, best: a } = await this.prices(e, t, n);
		return r ? a[r] : i;
	}
	state(e) {
		return this.transaction("readonly", async (t, n) => await $(n.get(e)) ?? Xr());
	}
	pending(e, t) {
		return this.transaction("readonly", (n) => $(n.index("outbox").getAll(IDBKeyRange.bound([Q(e), t + 1], [Q(e), Zr]), 40)));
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
			let a = await $(i.get(e)) ?? Xr();
			if (a.generation !== void 0 && n.generation < a.generation) return !1;
			let o = a.generation !== n.generation;
			if (!o && a.cursor > n.cursor) return !1;
			if (o && n.erasedAt) {
				let o = r.index("outbox");
				for (let r of [e, Q(t)]) {
					let t = IDBKeyRange.bound([r, 0], [r, Zr]), i = o.openCursor(t);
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
}, $r = "/v1/me/listing-history", ei = "kosmore.listing-history", ti = (e) => typeof e == "number" && Number.isSafeInteger(e) && e >= 0;
function ni(e) {
	if (!e || !ti(e.generation) || !ti(e.cursor) || !ti(e.erasedAt) || typeof e.hasMore != "boolean" || !Array.isArray(e.records) || !e.records.every(At)) throw Error("Services returned invalid listing history.");
	return e;
}
var ri = class {
	link;
	store = new Qr();
	work = Promise.resolve();
	queued = /* @__PURE__ */ new Map();
	retry = /* @__PURE__ */ new Map();
	constructor(e) {
		this.link = e;
	}
	install() {
		let e = async () => {
			chrome.alarms && !await chrome.alarms.get(ei) && await chrome.alarms.create(ei, { periodInMinutes: 5 });
		};
		e().catch(() => {}), chrome.runtime.onStartup?.addListener(() => {
			e().catch(() => {}), this.schedule();
		}), chrome.alarms?.onAlarm.addListener((e) => {
			e.name === ei && chrome.tabs.query({ url: "https://kosmora.io/*" }).then((e) => {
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
		let n = t.filter((e) => (!e.subjectId || !e.finish || e.numberOne === void 0) && (e.copyId || e.relistOf));
		if (!n.length) return [];
		let r = await this.link(), i = r?.handle === e, a = await this.store.knownSubjects(e, i ? r.scope : void 0, n);
		return i && r.signal.throwIfAborted(), a;
	}
	async latest(e, t, n) {
		let r = await this.link(), i = r?.handle === e, a = await this.store.latest(e, i ? r.scope : void 0, t, n);
		if (i && r.signal.throwIfAborted(), !a) return;
		let { id: o, subjectId: s, startPrice: c, submittedAt: l, copyId: u } = a;
		return {
			id: o,
			subjectId: s,
			startPrice: c,
			submittedAt: l,
			copyId: u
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
			let t = Br(i.headers.get("Retry-After"));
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
			let i = ni(await (await this.checked(e, $r + "/changes?" + r)).json());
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
			let r = t.filter((e) => e.submittedAt > n.erasedAt && !(n.erasedAt && e.legacy) && e.subjectId !== "0" && e.startPrice.length <= 50).map(({ id: e, subjectId: t, copyId: n, startPrice: r, submittedAt: i, finish: a, numberOne: o }) => ({
				finish: a,
				numberOne: a === "fullart" ? void 0 : o,
				id: e,
				subjectId: t,
				copyId: n,
				startPrice: r,
				submittedAt: i
			}));
			r.length && await this.checked(e, $r + "/batch", "POST", {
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
			let i = await (await this.checked(n, $r + "?generation=" + r.generation, "DELETE")).json();
			if (!ti(i.generation) || i.generation <= r.generation || !ti(i.erasedAt)) throw Error("Services could not confirm erasure.");
			await this.store.apply(n.scope, n.handle, {
				...i,
				records: [],
				hasMore: !1,
				cursor: 0
			}), await this.changed(n.handle);
		});
	}
}, ii = class {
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
}, ai = class {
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
}, oi = class {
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
function si(e) {
	return !e.interests || [...e.interests].some((e) => !e.aborted);
}
function ci(e) {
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
var li = 864e5, ui = "kosmore.deferredCard", di = "kosmore.pendingAccountLink", fi = 1;
function pi() {
	let t = new ii(), n = "", r, a = !0, o, s = new AbortController(), c = 0, l = /* @__PURE__ */ new Map(), u = /* @__PURE__ */ new Map(), d = !1, f, p, m, h = 0, g = 0, v = /* @__PURE__ */ new Map(), y, b = 0, x = new ai(), S = new oi(), C = /* @__PURE__ */ new Set(), w, T = fetch(chrome.runtime.getURL("services-config.json")).then(async (e) => {
		if (!e.ok) throw Error("Could not load the packaged Services URL.");
		let t = H(await e.json());
		if (typeof t.defaultBaseUrl != "string") throw Error("Missing defaultBaseUrl in services-config.json.");
		return {
			defaultBase: pt(t.defaultBaseUrl),
			legacyBase: typeof t.legacyBaseUrl == "string" ? pt(t.legacyBaseUrl) : void 0
		};
	}), E = Promise.all([t.connection(), T]).then(async ([e, i]) => {
		r = i.defaultBase;
		let s = e?.base || r;
		a = e?.usesDefault ?? (s === r || s === i.legacyBase), n = a ? r : s;
		let c = !!e && e.base !== n;
		o = c ? void 0 : e?.session, e && (c || e.usesDefault === void 0) && await t.saveConnection({
			base: n,
			usesDefault: a,
			session: o
		}, c), p = (await chrome.storage.session?.get(di))?.[di], p && p.target !== n && await F(), c && await j();
		let l = (await chrome.storage?.session?.get(ui))?.[ui];
		l?.base === n && l?.player === o?.playerId && K(l?.id) && (w = l.id);
	}), D = Promise.resolve(), O = (e) => {
		let t = D.then(e);
		return D = t.catch(() => {}), t;
	}, ee = fetch(chrome.runtime.getURL("card-cache-config.json")).then(async (e) => {
		let t = H(await e.json()), n = t.retentionDays, r = t.freshnessSeconds;
		if (typeof n != "number" || !Number.isInteger(n) || n < 1 || typeof r != "number" || !Number.isInteger(r) || r < 1 || r > n * 86400) throw Error("Invalid card cache configuration.");
		return {
			retention: n * li,
			freshness: r * 1e3
		};
	});
	ee.catch(() => {}), E.catch(() => {});
	let k = new ri(async () => {
		await E;
		let e = o, t = n, r = s.signal;
		if (!(!e?.handle || e.blocked || e.expiresAt <= Date.now() || e.scopes && !e.scopes.includes("listings"))) return {
			scope: JSON.stringify([t, e.playerId]),
			handle: e.handle.toLowerCase(),
			signal: r,
			async request(n, i = "GET", a) {
				let s = await N(t, n, r, e.token, a, i);
				return s.status === 403 && (await s.clone().json().catch(() => ({})))?.error === "scope_missing" ? await O(async () => {
					!r.aborted && o === e && await M(t, {
						...e,
						scopes: (e.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				}) : await le(s, t, e, r), s;
			}
		};
	});
	k.install();
	let te = new Yr(async () => {
		await E;
		let e = o, t = n, r = s.signal;
		if (!(!e || e.blocked || e.expiresAt <= Date.now())) return {
			scope: JSON.stringify([t, e.playerId]),
			signal: r,
			async read(n, i, a) {
				let o = await N(t, n, a, e.token, void 0, "GET", void 0, i);
				return await le(o, t, e, r), o;
			}
		};
	});
	te.install();
	let A = () => ({
		base: n,
		...o && {
			playerId: o.playerId,
			handle: o.handle ?? "Linked Kosmora account",
			expiresAt: o.expiresAt,
			blocked: o.blocked
		}
	});
	async function j(e) {
		w = e, e ? await chrome.storage?.session?.set({ [ui]: {
			id: e,
			base: n,
			player: o?.playerId
		} }).catch(() => {}) : await chrome.storage?.session?.remove(ui).catch(() => {});
	}
	async function M(e, r, i = a) {
		await F(), te.stop(), ge.clear(), s.abort(), s = new AbortController();
		for (let e of l.values()) e.resolve();
		l.clear();
		for (let e of u.values()) e.abort();
		u.clear(), C.clear(), x.clear(), S = new oi(), y = void 0, b = 0, h = 0, g = 0, v.clear(), n = e, a = i, o = r, await j(), await t.saveConnection({
			base: n,
			usesDefault: a,
			session: o
		}), await chrome.storage.local.set({ [ft]: crypto.randomUUID() });
	}
	async function N(e, t, n, r, i, a = i === void 0 ? "GET" : "POST", o, s) {
		return _("Services requests"), fetch(e + t, {
			method: a,
			headers: {
				"X-KosMore-Version": chrome.runtime.getManifest().version,
				...s && { "X-KosMore-Reports": s },
				...o && { "If-None-Match": o },
				...r && { Authorization: `Bearer ${r}` },
				...i !== void 0 && { "Content-Type": "application/json" }
			},
			...i !== void 0 && { body: JSON.stringify(i) },
			credentials: "omit",
			cache: "no-store",
			redirect: "error",
			signal: s === void 0 ? AbortSignal.any([n, AbortSignal.timeout(15e3)]) : n
		});
	}
	let ne = (e) => btoa(String.fromCharCode(...e)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), P = () => ne(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
	async function F() {
		p && (await chrome.storage.session.remove(di), p = void 0, await chrome.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [fi] }));
	}
	async function I(e) {
		await chrome.storage.session.set({ [di]: e }), p = e;
	}
	async function re(e, t, n) {
		let r = P(), i = P(), a = async (e) => ne(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)))), o = t ? await a(t) : void 0, s = p;
		if (s && s.target === e && s.expiresAt > Date.now() && (!t || s.inviteHash === o)) return s;
		await F();
		let c = Date.now() + 6e5, l = await N(e, "/v1/connect/start", n, void 0, {
			redirectUri: chrome.identity.getRedirectURL("kosmore-services"),
			handoffChallenge: await a(r),
			state: i,
			...t && { inviteCode: t }
		});
		if (!l.ok) throw H(await l.json().catch(() => ({}))).error === "invite_unavailable" ? Error("This invite is unavailable. Ask the administrator for a new code.") : Error(`Services could not start account linking (HTTP ${l.status}).`);
		let u = new URL(H(await l.json()).authorizationUrl);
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
	async function ie(e, t, a = !1) {
		let o = pt(e);
		if (a && !chrome.declarativeNetRequest?.updateSessionRules) throw Error("This browser cannot receive a sign-in link in another tab.");
		if (!await chrome.permissions.contains({ origins: [mt(o)] })) throw Error("Allow access to the Services host before connecting.");
		f?.abort();
		let c = new AbortController();
		f = c;
		let l = await O(async () => {
			c.signal.throwIfAborted(), n !== o && await M(o, void 0, o === r);
			let e = AbortSignal.any([c.signal, s.signal]), i = await re(o, t?.trim(), e);
			if (e.throwIfAborted(), a) {
				let e = chrome.runtime.id + "\\.chromiumapp\\.org";
				await I(i), await chrome.declarativeNetRequest.updateSessionRules({
					removeRuleIds: [fi],
					addRules: [{
						id: fi,
						action: {
							type: chrome.declarativeNetRequest.RuleActionType.REDIRECT,
							redirect: { regexSubstitution: chrome.runtime.getURL("link-complete.html") + "#\\1" }
						},
						condition: {
							regexFilter: `^https://${e}/kosmore-services\\?((code|error)=[A-Za-z0-9_-]+&state=${i.state})$`,
							isUrlFilterCaseSensitive: !0,
							resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME]
						}
					}]
				});
			} else await F();
			return i;
		});
		if (a) return { url: l.authorizationUrl };
		let u = AbortSignal.any([c.signal, s.signal]);
		u.throwIfAborted();
		let d;
		try {
			d = await chrome.identity.launchWebAuthFlow({
				url: l.authorizationUrl,
				interactive: !0
			});
		} catch (e) {
			throw /couldn.t create a browser window/i.test(i(e)) ? (await O(async () => {
				u.throwIfAborted(), await I(l);
			}), Error("The browser could not open the sign-in window. Choose Copy Link to continue in another tab.")) : e;
		}
		if (!d) throw Error("Kosmora did not complete account linking.");
		return ae(l, d, u);
	}
	async function L(e) {
		let { link: t, signal: r } = await O(async () => {
			let t = p;
			if (!t || t.target !== n || t.expiresAt <= Date.now()) throw Error("This link has expired or has already been used. Return to KosMore Settings.");
			let r = new URLSearchParams(e).getAll("state");
			if (r.length !== 1 || r[0] !== t.state) throw Error("This callback does not match the link from KosMore Settings.");
			await F();
			let i = f ??= new AbortController();
			return {
				link: t,
				signal: AbortSignal.any([i.signal, s.signal])
			};
		});
		return ae(t, chrome.identity.getRedirectURL("kosmore-services") + "?" + e, r);
	}
	async function ae(e, t, n) {
		let { target: r, verifier: i, state: a } = e, o = chrome.identity.getRedirectURL("kosmore-services"), s = new URL(t), c = s.searchParams.get("code");
		if (s.origin + s.pathname !== o || s.hash || s.searchParams.getAll("state").length !== 1 || s.searchParams.get("state") !== a) throw Error("Kosmora returned an invalid account-linking callback.");
		let l = s.searchParams.get("error");
		if (l === "whitelist_required") throw Error("Approval required. Enter a tester invite or ask the administrator for access.");
		if (l === "invite_unavailable") throw Error("This invite is unavailable. Ask the administrator for a new code.");
		if (!c || s.searchParams.has("error") || s.searchParams.getAll("code").length !== 1) throw Error("Kosmora account linking was declined or failed.");
		let u = await N(r, "/v1/connect/exchange", n, void 0, {
			code: c,
			handoffVerifier: i
		});
		if (!u.ok) throw Error(`Services could not complete account linking (HTTP ${u.status}).`);
		let d = H(await u.json()), f = d.accessToken, p = Date.parse(String(d.expiresAtUtc));
		if (typeof f != "string" || !f || !Number.isFinite(p) || p <= Date.now()) throw Error("Services returned an invalid session.");
		let m = await N(r, "/v1/me", n, f);
		if (!m.ok) throw Error(`Services could not verify the linked account (HTTP ${m.status}).`);
		let h = H(await m.json());
		if (typeof h.id != "string" || !/^[a-f0-9]{24}$/.test(h.id)) throw Error("Services returned an invalid player identity.");
		n.throwIfAborted();
		let g = h.id;
		return O(async () => (n.throwIfAborted(), await M(r, {
			token: f,
			expiresAt: p,
			scopes: Array.isArray(d.scopes) ? d.scopes : void 0,
			playerId: g,
			handle: typeof h.handle == "string" ? h.handle : void 0
		}), k.schedule(), A()));
	}
	let oe = (e, t) => JSON.stringify([e, t]), R = (e, t, n) => JSON.stringify([
		e,
		t,
		n
	]);
	async function z(e, r) {
		let i = o, a = n, c = s.signal, { retention: l, freshness: u } = await ee, d = await t.get("cards", oe(a, e)), f = (r && i && !i.blocked && i.handle?.toLowerCase() === r && i.expiresAt > Date.now() ? await Promise.all(["all", e].map((e) => t.get("listings", R(a, i.playerId, e)))) : []).filter((e) => !!e && (e.freshUntil ?? 0) > Date.now()).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0];
		c.throwIfAborted();
		let p = Date.now(), m = d ? Math.min(d.fetchedAt + u, d.freshUntil) : 0, h = f?.listings.filter((t) => t.subjectId === e && Date.parse(t.endsAt) > p);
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
	async function se(e, t) {
		if (!e.length) return;
		let n = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		await Promise.allSettled(n.flatMap((n) => n.id === void 0 ? [] : [chrome.tabs.sendMessage(n.id, {
			op: "servicesValidation",
			ids: e,
			receivedAt: t
		}, { frameId: 0 })]));
	}
	async function ce(e, t) {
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
	async function le(e, t, n, r) {
		return e.status !== 401 && e.status !== 403 ? !1 : (await O(async () => {
			!r.aborted && o === n && await M(t, e.status === 403 ? {
				...n,
				blocked: !0
			} : void 0);
		}), !0);
	}
	async function ue(e) {
		let r = o, i = n, a = s.signal;
		if (!r || !e || r.handle?.toLowerCase() !== e || r.blocked || r.expiresAt <= Date.now() || r.scopes && !r.scopes.includes("listings")) return;
		let c = R(i, r.playerId, "all"), l = await t.get("listings", c);
		if (a.throwIfAborted(), (l?.freshUntil ?? 0) > Date.now() || Math.max(b, h) > Date.now()) return;
		if (y) return y;
		let u = (async () => {
			let e = Date.now(), n = await N(i, "/v1/me/listings", a, r.token);
			if (n.status === 403 && (await n.clone().json().catch(() => ({})))?.error === "scope_missing") {
				await O(async () => {
					!a.aborted && o === r && await M(i, {
						...r,
						scopes: (r.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				});
				return;
			}
			if (await le(n, i, r, a)) return;
			if (!n.ok) {
				b = Date.now() + Br(n.headers.get("Retry-After")), n.status === 429 && (h = b);
				return;
			}
			let s = H(await n.json()).auctions;
			if (!Array.isArray(s)) throw Error("Invalid listing snapshot.");
			let u = s.flatMap((e) => {
				let t = H(H(e).card).id;
				if (!K(t)) throw Error("Invalid listing card.");
				return _t([e], t).map((e) => ({
					...e,
					subjectId: t
				}));
			}), d = Date.now(), f = Date.parse(n.headers.get("X-KosMore-Fresh-Until") ?? "");
			await t.save([], [{
				key: c,
				startedAt: e,
				fetchedAt: d,
				freshUntil: Number.isFinite(f) ? f : d + 6e4,
				listings: u
			}], a);
			let p = new Set([...l?.listings ?? [], ...u].flatMap((e) => e.subjectId ? [e.subjectId] : []));
			p.size && JSON.stringify(l?.listings) !== JSON.stringify(u) && ce([...p], {}).catch(() => {});
		})().catch((e) => {
			throw a.aborted || (b = Date.now() + 15e3), e;
		}).finally(() => {
			y === u && (y = void 0);
		});
		return y = u, u;
	}
	async function B(n, r, i, a, o) {
		let s = Date.now(), c = await N(r, "/v1/cards/details", a, i.token, {
			ids: [...n].sort((e, t) => e.length - t.length || e.localeCompare(t)),
			includeMyListings: o,
			...o && { preferScopedBatch: !0 }
		});
		if (await le(c, r, i, a)) return;
		if (!c.ok) {
			h = Date.now() + Br(c.headers.get("Retry-After")), g = c.status === 429 ? 0 : h;
			return;
		}
		let l = H(await c.json());
		if (o && l.myListingsStatus === "scope-missing" && (b = i.expiresAt), !Array.isArray(l.cards)) throw Error("Invalid Services batch.");
		a.throwIfAborted();
		let u = new Set(n), d = [], f = {}, p = [], m = [], y = /* @__PURE__ */ new Set(), x = Date.now(), S = x + Br(c.headers.get("Retry-After"), l.retryAfterSeconds), C = await t.getCards(n.map((e) => oe(r, e))), w = new Map(n.map((e, t) => [e, C[t]]));
		for (let t of l.cards) try {
			let n = H(t), a = n.id;
			if (!K(a) || !u.delete(a)) continue;
			if (o && l.myListingsStatus === "fresh" && Array.isArray(n.myListings)) {
				let e = Date.parse(String(l.myListingsFreshUntilUtc));
				y.add(a), m.push({
					key: R(r, i.playerId, a),
					startedAt: s,
					fetchedAt: x,
					freshUntil: Number.isFinite(e) ? e : x + 6e4,
					listings: _t(n.myListings, a).map((e) => ({
						...e,
						subjectId: a
					}))
				});
			}
			if (o && l.myListingsStatus === "unavailable" && (b = Math.max(b, S)), n.status !== "fresh" && n.status !== "stale" && n.status !== "notFound") {
				v.set(a, S);
				continue;
			}
			let c = Date.parse(String(n.fetchedAtUtc)), h = Date.parse(String(n.freshUntilUtc));
			if (!Number.isFinite(c) || !Number.isFinite(h) || h < c) throw Error("Invalid Services cache timestamps.");
			n.status === "stale" && v.set(a, S);
			let g = oe(r, a), _ = w.get(a);
			if (_ && (_.fetchedAt > c || _.fetchedAt === c && _.freshUntil >= h)) continue;
			let C = n.status === "notFound" ? {
				key: g,
				fetchedAt: c,
				freshUntil: h,
				missing: !0
			} : {
				key: g,
				fetchedAt: c,
				freshUntil: n.status === "stale" ? Math.min(h, x) : h,
				card: gt(n.details, a)
			};
			if (_?.card && C.card) for (let t of e) {
				let e = C.card.markets[t];
				C.card.markets[t] = Qn(t, _.card.markets[t], _.fetchedAt, {
					history: e,
					at: c
				});
			}
			p.push(C), _ && _.missing === C.missing && JSON.stringify(_.card) === JSON.stringify(C.card) || d.push(a), _ || (f[a] = c);
		} catch {
			K(t?.id) && v.set(t.id, S);
		}
		for (let e of u) v.set(e, S);
		a.throwIfAborted(), await Promise.all(m.map(async (e) => {
			let n = await t.get("listings", e.key);
			n && JSON.stringify(n.listings) === JSON.stringify(e.listings) && y.delete(JSON.parse(e.key)[2]);
		})), await t.save(p, m, a), a.throwIfAborted();
		let T = p.filter((e) => e.card && e.freshUntil > x && w.get(e.card.id)?.card && !d.includes(e.card.id));
		T.length && _("Unchanged price validations", T.length);
		let E = [.../* @__PURE__ */ new Set([...d, ...y])];
		return E.length && ce(E, f).catch(() => {}), {
			affected: E,
			receivedAt: x
		};
	}
	async function de() {
		d = !0;
		try {
			for (; l.size;) {
				for (let [e, t] of l) si(t) || (l.delete(e), t.resolve());
				if (!l.size) break;
				let { selected: e, includeMyListings: t, restricted: r } = ci(l), i, a = o, c = s.signal, u = n;
				try {
					if (c.throwIfAborted(), a && !a.blocked && a.expiresAt > Date.now() && h <= Date.now()) {
						let n = e.map(([e]) => e), o = !t && e.some(([, e]) => !e.background), s = o ? x.forDemand(n) : [], d = new Set(s);
						if (o && !r) {
							w && d.add(w);
							for (let e of C) d.add(e);
						}
						let f = [...d].filter((e) => !l.has(e) && (v.get(e) ?? 0) <= Date.now()), p = new Set(await me([...n, ...f], u));
						c.throwIfAborted();
						let m = n.filter((e) => p.has(e) && si(l.get(e))), h = m.length;
						if (m.length && m.length < 100) {
							let t = new Set(x.forDemand(n));
							for (let n of f) if (!(!p.has(n) || l.has(n) || !t.has(n) && (r || !C.has(n) && n !== w)) && (C.delete(n), pe(n, !1, { background: !0 }), e.push([n, l.get(n)]), m.push(n), m.length === 100)) break;
						}
						w && (m.includes(w) || !p.has(w) && f.includes(w)) && await j(), c.throwIfAborted(), m.length && (S.record(m, m.slice(h)), i = await B(m, u, a, c, t || m.every((e) => l.get(e)?.privateDemand)));
					}
				} catch {
					c.aborted || (g = h = Date.now() + 15e3);
				} finally {
					for (let [t, n] of e) l.get(t) === n && l.delete(t), n.resolve();
					c.aborted || se(e.map(([e]) => e).filter((e) => !i?.affected.includes(e)), i?.receivedAt ?? Date.now()).catch(() => {});
				}
			}
		} finally {
			d = !1;
		}
	}
	function fe(e, t, n = {}) {
		if (!(!o || o.blocked || o.expiresAt <= Date.now() || h > Date.now() || (v.get(e) ?? 0) > Date.now())) return C.delete(e), pe(e, t, n);
	}
	function pe(e, t, { interactive: n = !1, background: r = !1, scoped: i = !1, interest: a } = {}) {
		let o = l.get(e);
		if (o) return o.interactive ||= n, o.privateDemand ||= t, o.background &&= r, o.scoped ||= i, a ? o.interests?.add(a) : o.interests = void 0, o.promise;
		let s, c = new Promise((e) => {
			s = e;
		});
		return l.set(e, {
			promise: c,
			resolve: s,
			interactive: n,
			privateDemand: t,
			background: r,
			scoped: i,
			interests: a && /* @__PURE__ */ new Set([a])
		}), !d && m === void 0 && (m = setTimeout(() => {
			m = void 0, de().catch(() => {});
		}, 35)), c;
	}
	async function me(e, n) {
		let { freshness: r } = await ee, i = await t.getCards(e.map((e) => oe(n, e))), a = Date.now();
		return e.filter((e, t) => {
			let n = i[t];
			return !n || Math.min(n.freshUntil, n.fetchedAt + r) <= a;
		});
	}
	async function he(e, r, i, a = !1, u = !1, d = !1, f = !1, p = !1, m = !1) {
		if (o && o.expiresAt <= Date.now() && await O(async () => {
			o && o.expiresAt <= Date.now() && await M(n);
		}), !n) return {};
		let _ = s.signal;
		if (i || d) {
			if (!o || o.blocked || d && h > Date.now()) return {};
			let t = await me([...new Set(e)], n);
			if (_.throwIfAborted(), d) return await Promise.all(t.map((e) => fe(e, !1, { background: !0 }))), {};
			for (let e of t) l.has(e) || (C.add(e), C.size > 500 && C.delete(C.values().next().value));
			return !w && C.size && await j(C.values().next().value), {};
		}
		let { retention: y } = await ee, x = Date.now();
		if (x - c >= 36e5) {
			c = x;
			for (let [e, t] of v) t <= x && v.delete(e);
			t.prune(x - y).catch(() => {});
		}
		let T = {}, E = [...new Set(e)];
		a || S.demand(E);
		let D = u && r !== void 0 && o?.handle?.toLowerCase() === r && !o.blocked && (!o.scopes || o.scopes.includes("listings"));
		if (p) {
			let e = await Promise.all(E.map((e) => z(e, r)));
			_.throwIfAborted();
			let t = E.filter((t, n) => (T[t] = e[n], e[n].stale)), n = !!D && b <= Date.now() && t.some((e) => T[e].listings === void 0);
			await Promise.all(t.map((e) => fe(e, n, { scoped: !0 }))), _.throwIfAborted(), await Promise.all(t.map(async (e) => {
				T[e] = await z(e, r);
			}));
		}
		return await Promise.all(E.map(async (e) => {
			let t = T[e] ?? await z(e, r);
			_.throwIfAborted();
			let n = D && t.listings === void 0;
			if (t.stale && !a && !p) {
				let i = fe(e, n && b <= Date.now(), {
					interactive: m,
					scoped: f
				});
				(n || !t.card) && (await i, _.throwIfAborted(), t = await z(e, r));
			}
			if (n && !t.missing && t.listings === void 0) {
				try {
					await ue(r);
				} catch (e) {
					if (!t.card || _.aborted) throw e;
				}
				_.throwIfAborted(), t = await z(e, r);
			}
			let i = Math.max(h, v.get(e) ?? 0);
			t.sampledAt ??= Date.now(), t.status = t.stale ? l.has(e) ? "pending" : g > t.sampledAt ? "failed" : i > t.sampledAt ? "deferred" : "failed" : "fresh", i > t.sampledAt && (t.retryAt = i), T[e] = t;
		})), (await xr(E).catch(() => [])).forEach((e, t) => {
			e.length && (T[E[t]].samples = e);
		}), _.throwIfAborted(), T;
	}
	let ge = /* @__PURE__ */ new Map();
	async function _e(e, t, r, i) {
		let a = o, c = s.signal, l = await Mn(), u = l.focusAccounts?.[e];
		if (r || i !== void 0) {
			if (!l.packOpeningsEnabled || i !== void 0 && !u?.chase) throw Error("Enable Pack Openings and the requested tools for this player.");
		} else if (!l.fusionSettingsEnabled || !u?.enabled) throw Error("Enable Focus recommendations during Fusion for the linked player.");
		if (!a || a.expiresAt <= Date.now() || a.handle?.toLowerCase() !== e) throw Error("Connect this player to KosMore Services for recommendations.");
		if (a.blocked) throw Error("KosMore Services access is blocked. Check Settings.");
		if (c.throwIfAborted(), i !== void 0) {
			if (!Array.isArray(i) || i.length > 100 || !i.every(K)) throw Error("Invalid chase cards.");
			let t = await he(i, e, !1, !1, !1, !1, !1, !0);
			return c.throwIfAborted(), Object.values(t).flatMap(({ card: e, stale: t }) => e && !t ? [{
				id: e.id,
				name: e.name,
				rarity: e.rarity,
				families: e.families.map((e) => e.id),
				familyNames: Object.fromEntries(e.families.map((e) => [e.id, e.name])),
				quests: e.quests
			}] : []);
		}
		let d = "kosmore.fusionSnapshot." + (t ? "prices" : "catalog"), f = ge.get(d);
		if (f) return f;
		let p = (async () => {
			let r = (await chrome.storage.local.get(d))[d], i = r?.account === e && r.base === n && (!t || r.value.reportDate === Jn());
			if (c.throwIfAborted(), i && r.until > Date.now()) try {
				return t ? Xn(r.value) : Yn(r.value);
			} catch {
				r.etag = void 0;
			}
			let o = await N(n, "/v1/fusion/" + (t ? "quest-prices/yesterday" : "family-catalog"), c, a.token, void 0, "GET", i ? r.etag : void 0);
			if (!o.ok && o.status !== 304) throw o.status === 401 || o.status === 403 ? Error("Check this player's KosMore Services connection in Settings.") : o.status === 429 ? Error("KosMore Services request limit reached. Try again later.") : !t && o.status === 503 && (await o.json().catch(() => null))?.error === "catalog_preparing" ? Error("KosMore Services is preparing the family catalog. Retry in a few seconds.") : Error(t ? "Yesterday’s plain sale report is unavailable." : "Could not load the family catalog (HTTP " + o.status + "). You can still change focuses manually.");
			let s = o.status === 304 && i ? r.value : await o.json(), l = t ? Xn(s) : Yn(s);
			return c.throwIfAborted(), await chrome.storage.local.set({ [d]: {
				base: n,
				account: e,
				until: Date.now() + (t ? 3e5 : 36e5),
				etag: o.headers.get("ETag") ?? (o.status === 304 ? r?.etag : void 0),
				value: l
			} }).catch(() => {}), l;
		})();
		ge.set(d, p);
		try {
			return await p;
		} finally {
			ge.get(d) === p && ge.delete(d);
		}
	}
	return chrome.runtime.onMessage.addListener((e, c, l) => {
		if (c.id !== chrome.runtime.id || !e || typeof e.requestId != "string") return !1;
		let d = c.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), p = c.frameId === 0 && c.tab && c.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("link-complete.html"), m = c.tab && c.frameId === 0 && c.url?.startsWith("https://kosmora.io/");
		return !(d && [
			"fusionCatalog",
			"fusionPrices",
			"fusionChases",
			"servicesBatchUsage",
			"servicesStatus",
			"servicesRetry",
			"servicesSave",
			"servicesConnect",
			"servicesCopyLink",
			"servicesDisconnect",
			"servicesEraseHistory",
			"reportState",
			"reportClear"
		].includes(e.op)) && !(p && e.op === "servicesFinishLink") && !(m && [
			"fusionChases",
			"fusionCatalog",
			"fusionPrices",
			"servicesPreviewName",
			"servicesNearby",
			"reportState",
			"reportDay",
			"reportRefresh",
			"reportOpen",
			"servicesRead",
			"servicesObserve",
			"servicesPrefetch",
			"servicesPeek",
			"servicesCollectionVisible",
			"servicesCollectionAhead"
		].includes(e.op)) ? !1 : (E.then(async () => {
			switch (e.op) {
				case "fusionChases":
					if (!Array.isArray(e.ids)) throw Error("Invalid chase cards.");
					return _e(e.account, !1, d, e.ids);
				case "fusionCatalog":
				case "fusionPrices": return _e(e.account, e.op === "fusionPrices", d || /^\/(packs|families)\/?$/.test(new URL(c.url).pathname));
				case "reportOpen":
				case "reportState":
				case "reportRefresh":
				case "reportClear":
				case "reportDay": return te.handle(e.op, e.day);
				case "servicesBatchUsage": return e.reset && (S = new oi()), S.snapshot();
				case "servicesPreviewName": return o?.handle && !o.blocked && o.expiresAt > Date.now() && o.handle.toLowerCase() === e.account ? o.handle : null;
				case "servicesStatus": return o && o.expiresAt <= Date.now() && await O(async () => {
					o && o.expiresAt <= Date.now() && await M(n);
				}), A();
				case "servicesRetry": return O(async () => {
					let e = o;
					if (!e?.blocked) return A();
					let t = await N(n, "/v1/me", s.signal, e.token);
					if (t.status === 401) await M(n);
					else if (t.ok) await M(n, {
						...e,
						blocked: !1
					});
					else if (t.status !== 403) throw Error("Services is temporarily unavailable.");
					return A();
				});
				case "servicesSave": {
					if (typeof e.base != "string") throw Error("Invalid Services URL.");
					let i = e.base ? pt(e.base) : r;
					return i !== n && f?.abort(), O(async () => {
						let e = i === r;
						return i === n ? a !== e && (await t.saveConnection({
							base: n,
							session: o,
							usesDefault: e
						}, !1), a = e) : await M(i, void 0, e), A();
					});
				}
				case "servicesFinishLink":
					if (typeof e.query != "string" || e.query.length > 1024) throw Error("Invalid account-linking callback.");
					return L(e.query);
				case "servicesConnect":
				case "servicesCopyLink":
					if (typeof e.base != "string") throw Error("Invalid Services URL.");
					return ie(e.base, typeof e.inviteCode == "string" ? e.inviteCode : void 0, e.op === "servicesCopyLink");
				case "servicesEraseHistory":
					if (typeof e.playerId != "string" || typeof e.base != "string") throw Error("Confirm the linked account.");
					return await k.erase(e.playerId, e.base), A();
				case "servicesDisconnect": return f?.abort(), O(async () => {
					let e = o, t = n;
					if (await M(t), e && e.expiresAt > Date.now()) {
						let n = await N(t, "/v1/disconnect", s.signal, e.token, {});
						if (!n.ok && n.status !== 401) throw Error("Disconnected locally. Services could not revoke the previous session.");
					}
					return A();
				});
				case "servicesNearby":
					if (!Array.isArray(e.ids) || e.ids.length > 200 || !e.ids.every(K)) throw Error("Invalid nearby card candidates.");
					return x.update(c.documentId ?? String(c.tab?.id), e.ids), [];
				case "servicesCollectionAhead": {
					if (!Array.isArray(e.ids) || e.ids.length > 100 || !e.ids.every(K)) throw Error("Invalid collection card request.");
					let t = new Set(e.ids), n = c.documentId ?? String(c.tab?.id);
					if (u.get(n)?.abort(), u.delete(n), !t.size) return [];
					let r = new AbortController();
					u.set(n, r);
					try {
						await Promise.all([...t].map((e) => fe(e, !1, {
							scoped: !0,
							background: !0,
							interest: r.signal
						})));
					} finally {
						u.get(n) === r && u.delete(n);
					}
					return [];
				}
				case "servicesCollectionVisible": {
					if (!Array.isArray(e.ids) || e.ids.length > 100 || !e.ids.every(K)) throw Error("Invalid collection card request.");
					let t = [...new Set(e.ids)], r = s.signal;
					S.demand(t);
					let i = new Set(await me(t, n));
					r.throwIfAborted();
					for (let e of i) fe(e, !1, { scoped: !0 });
					return t.filter((e) => !i.has(e));
				}
				default:
					if (!Array.isArray(e.ids) || e.ids.length > 500 || !e.ids.every(K)) throw Error("Invalid card request.");
					return he(e.ids, typeof e.account == "string" && /^[a-z0-9_]{1,24}$/.test(e.account) ? e.account : void 0, e.op === "servicesObserve", e.op === "servicesPeek", e.op === "servicesRead" && e.includeMyListings === !0, e.op === "servicesPrefetch", e.collection === !0, e.op === "servicesRead" && e.waitForRefresh === !0, e.op === "servicesRead" && e.interactive === !0);
			}
		}).then((t) => l({
			requestId: e.requestId,
			ok: !0,
			data: t
		}), (t) => l({
			requestId: e.requestId,
			ok: !1,
			error: i(t)
		})), !0);
	}), k;
}
// src/shared/policy-inputs.ts
function mi(e, t, n) {
	let r = (...e) => e.some((e) => t.has("Card." + e)), i = !e.rarity && (n || r("Rarity", "DiscountPrice") || [...t].some((e) => /^Card\.Is(Common|Uncommon|Rare|Epic|Legendary|Mythic)$/.test(e))), a = r("DiscountPrice", "IsEligibleForDiscount"), o = r("LastSale", "LastSaleDate", "Median", "HighSale", "LowSale", "SaleCount"), s = r("MyLastListing", "HasMyLastListing"), c = r("IsMine") && e.isMine === void 0 || r(...ir, "CopyId") || a || e.numberOne === void 0 && (n || r("IsNumberOne", "LastSale", "LastSaleDate") || !!(e.copyId || e.openingIds || e.albumId) && (o || s || r(...or)));
	return {
		market: i || o || r("Families", "HasFamilies", "FamilyIds", "QuestIds", "IsQuest", ...or),
		sales: o,
		discount: a,
		copy: c,
		native: c || i || !e.variant || r(...ar, "Families", "HasFamilies", "FamilyIds", "IsQuest"),
		listings: a || r("LowestListed", "LowestListingBids"),
		latest: s
	};
}
var hi = {
	defaultBaseUrl: "https://kosmore-api.syksystem.com",
	legacyBaseUrl: "https://kosmore-api.syksystem.com"
}, gi = {
	retentionDays: 30,
	freshnessSeconds: 300
}, _i = new ii(), vi = new Qr();
async function yi(e, t, n, r, i) {
	let a = await _i.connection(), o = a?.base ?? hi.defaultBaseUrl, s = a?.session, c = s && !s.blocked && s.handle?.toLowerCase() === n && s.expiresAt > Date.now() ? s.playerId : void 0, l = c && JSON.stringify([o, c]), u = new Kn(chrome.storage.local, chrome.storage.session), d = e.map((e) => mi(e, t, i)), f = [...new Set(e.flatMap((e, t) => d[t].market ? [e.subjectId] : []))], p = o && f.length ? await _i.getCards(f.map((e) => JSON.stringify([o, e]))) : [], m = new Map(f.map((e, t) => [e, p[t]])), h = n ? [...new Set(e.flatMap((e, t) => d[t].copy && !e.copyId ? e.openingIds ?? [] : []))] : [], g = new Map(await Promise.all(h.map(async (e) => [e, await wr(n, e)]))), _ = c && d.some((e) => e.listings) ? await _i.get("listings", JSON.stringify([
		o,
		c,
		"all"
	])) : void 0, v = n && d.some((e) => e.listings) ? Mt(n) : void 0, y = v ? (await chrome.storage.local.get(v))[v] : void 0, b = /* @__PURE__ */ new Map(), x = /* @__PURE__ */ new Map();
	function S(e, t) {
		let r = e + ":" + t, i = b.get(r) ?? Cr(n, e, t);
		return b.set(r, i), i;
	}
	let C = /* @__PURE__ */ new Map();
	function w(e, t) {
		let n = C.get(t);
		return n || C.set(t, n = vi.prices(e, l, t)), n;
	}
	let T = await Promise.all(e.map(async (e, i) => {
		let a = e.subjectId, s = d[i], l = m.get(a), f = !e.copyId && s.copy && e.openingIds ? cr(e, e.openingIds.map((e) => g.get(e))) : void 0, p;
		if (n && s.copy && !e.copyId && e.albumId) {
			let t = x.get(e.albumId) ?? Dr(n, e.albumId);
			x.set(e.albumId, t), p = Or(await t, e);
		}
		let h = e.copyId ?? f?.card.instanceId ?? p?.copyId, [v, b, C, T, E, D, O] = await Promise.all([
			n && s.native ? S(a, "details") : void 0,
			n && s.native && (h || !e.rarity && e.variant) ? S(a, h?.toLowerCase() ?? "group:" + V(e.variant)) : void 0,
			n && s.latest ? w(n, a) : void 0,
			n && s.discount && h ? u.tracked(n, a) : void 0,
			t.has("Card.LastSale") || t.has("Card.LastSaleDate") ? yr(a) : void 0,
			s.listings && c ? _i.get("listings", JSON.stringify([
				o,
				c,
				a
			])) : void 0,
			n && (s.copy || t.has("Card.OwnedCopyCount")) ? S(a, "ownership") : void 0
		]), ee = (D?.startedAt ?? D?.fetchedAt ?? -1) >= (_?.startedAt ?? _?.fetchedAt ?? -1) ? D : _, k = Date.now(), te = ee?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > k), A = Pr(v, O);
		if (A && O?.source === "fusion" && O.at > v.at) {
			let e = O.ownership?.ids;
			A = {
				...A,
				copiesKnown: !1,
				copies: A.copies.filter((t) => e ? e.includes(t.id.toLowerCase()) : !(b?.removed && t.id.toLowerCase() === h?.toLowerCase()))
			};
		}
		let j = y?.copies[a], M = A && A.copiesKnown !== !1 && (!j || v.at >= j.at) ? {
			at: v.at,
			finishes: Object.fromEntries(A.copies.flatMap((e) => e.auctionId && e.finishKnown !== !1 ? [[e.auctionId, $e(e)]] : [])),
			auctionIds: A.copies.flatMap((e) => e.auctionId ? [e.auctionId] : [])
		} : j, N = M && It(M), ne = ee?.startedAt ?? ee?.fetchedAt ?? 0;
		function P(e) {
			let t = N?.auctionIds, n = t && new Set([...t].filter((t) => !N?.finishes?.[t] || N.finishes[t] === e)), i = n && N && {
				...N,
				auctionIds: n,
				count: n.size
			}, o = i && i.at > ne ? i : te && {
				at: ne,
				count: te.filter((t) => et(e, t)).length
			}, c = s.discount && (Lt(y?.changes ?? {}, a, o, k, i, e) ?? (o && o.count > 0));
			return {
				myLast: C?.best[e]?.startPrice,
				discountKnown: s.discount && !!h && c !== void 0,
				discountBase: c === !1 && T ? sr(rt(e, T.listings), r) : void 0
			};
		}
		let F = {}, I = A?.copies.find((e) => e.id.toLowerCase() === h?.toLowerCase());
		function re(e, t, n) {
			let r = e === "numberOne" && I?.numberOne === void 0 ? "serial" : e, i = t === void 0 ? -1 : v.nativeTimes?.[I?.id + ":" + r] ?? v.at, a = t;
			n !== void 0 && f && f.at > i && (a = n, i = f.at), (h || e === "rarity") && b?.target?.[e] !== void 0 && (b.fieldTimes?.[e] ?? b.at) > i && (a = b.target[e], i = b.fieldTimes?.[e] ?? b.at), e === "rarity" && l?.card && l.fetchedAt > i ? F.rarity = l.card.rarity : a !== void 0 && (F[e] = a);
		}
		re("serial", I?.serial, f?.card.serial), re("numberOne", I?.numberOne ?? (I?.serial === void 0 ? void 0 : I.serial === 1), f?.card.serial === void 0 ? void 0 : f.card.serial === 1), re("variant", I?.finishKnown === !1 ? void 0 : I?.variant, f?.card.variant), re("rarity", v?.native?.rarity, f?.card.rarity);
		let ie = e.variant ?? F.variant, L = ie && V(ie), ae = L && l?.card?.markets[L], oe = l && Math.min(l.freshUntil, l.fetchedAt + gi.freshnessSeconds * 1e3), R = [_, D].filter((e) => e && (e.freshUntil ?? 0) > k).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0], z = R?.startedAt ?? R?.fetchedAt ?? 0, se = R && Object.values(y?.changes ?? {}).some((e) => e.subjectId === a && e.finish === L && (e.canceled ?? 0) > z && (e.listed ?? 0) <= z), ce = s.sales && L ? await Sr(a, L) : void 0;
		return {
			ownedStacks: hr(O, v),
			...t.has("Card.IsMine") && h && e.isMine === void 0 && { isMine: Fr(h, v, O, b) },
			copyId: h,
			observedCopy: F,
			native: A,
			observedSales: E,
			asOf: k,
			history: L ? Qn(L, ae, l?.fetchedAt, ce) : void 0,
			view: {
				card: l?.card && v?.native?.families && (v.nativeTimes?.families ?? v.at) > l.fetchedAt ? {
					...l.card,
					families: v.native.families
				} : l?.card,
				listings: se ? void 0 : R?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > k),
				stale: (oe ?? 0) <= k,
				until: oe ?? 0,
				listingsUntil: R?.freshUntil
			},
			...s.latest || s.discount ? {
				personalMarkets: Object.fromEntries(Je.map((e) => [e, P(e)])),
				...L ? P(Ze(L, F.numberOne ?? e.numberOne)) : { myLast: C?.latest?.startPrice }
			} : {}
		};
	}));
	if (c && d.some((e) => e.latest || e.listings)) {
		let e = await _i.connection();
		if (e?.base !== o || e.session?.token !== s?.token || e.session?.blocked || e.session?.playerId !== c || (e.session?.expiresAt ?? 0) <= Date.now()) throw Error("The KosMore Services account changed.");
	}
	return T;
}
function bi() {
	chrome.runtime.onMessage.addListener((e, t, n) => e?.op !== "policySnapshots" || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") || !Array.isArray(e.targets) || e.targets.length > 100 || !e.targets.every((e) => e && K(e.subjectId)) || !Array.isArray(e.fields) || !e.fields.every((e) => typeof e == "string") || e.account !== void 0 && !/^[a-z0-9_]{1,24}$/.test(e.account) ? !1 : (yi(e.targets, new Set(e.fields), e.account, e.threshold, e.minimums).then(n, () => n(null)), !0));
}
// src/shared/release.ts
var xi = "kosmore.githubRelease", Si = 18e5;
function Ci(e) {
	return typeof e == "string" && /^v?(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(e) && e.replace(/^v/, "").split(".").every((e) => Number(e) <= 65535);
}
function wi(e) {
	return Math.max(e.attemptedAt === void 0 ? 0 : e.attemptedAt + Si, e.retryAt ?? 0);
}
// src/release-check.ts
var Ti = "https://api.github.com/repos/SYKRyan/kosmore/releases/latest";
function Ei(e) {
	if (e.status !== 403 && e.status !== 429) return;
	let t = e.headers.get("retry-after"), n = Number(e.headers.get("x-ratelimit-reset")) * 1e3, r = t && /^\d+$/.test(t) ? Date.now() + Number(t) * 1e3 : Date.parse(t ?? ""), i = Math.max(Number.isFinite(r) ? r : 0, Number.isFinite(n) ? n : 0);
	return i > Date.now() ? i : void 0;
}
var Di = class {
	pending;
	async check(e) {
		if (this.pending) return this.pending;
		let t = (await chrome.storage.local.get("kosmore.githubRelease"))["kosmore.githubRelease"] ?? {};
		if (this.pending) return this.pending;
		let n = Date.now();
		return n < (t.retryAt ?? 0) || !e && n < wi(t) ? t : (this.pending = this.fetchRelease(t, n).finally(() => {
			this.pending = void 0;
		}), this.pending);
	}
	async fetchRelease(e, t) {
		let n = {
			...e,
			attemptedAt: t
		};
		delete n.retryAt, await chrome.storage.local.set({ [xi]: n });
		try {
			let e = await fetch(Ti, {
				headers: { Accept: "application/vnd.github+json" },
				credentials: "omit",
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(1e4)
			});
			if (!e.ok) {
				let t = Ei(e);
				throw t && (n.retryAt = t), Error("Release request failed");
			}
			let t = await e.json();
			if (t?.draft !== !1 || t.prerelease !== !1 || !Ci(t.tag_name)) throw Error("Invalid release");
			n.tag = t.tag_name, n.checkedAt = Date.now(), delete n.failed;
		} catch {
			n.failed = !0;
		}
		return await chrome.storage.local.set({ [xi]: n }), n;
	}
}, Oi = "kosmore.tooltipWindow.session", ki = "kosmore.tooltipWindow.size", Ai = "kosmore.tooltipWindow.scale", ji = "tooltip.html";
// src/tooltip-window-background.ts
function Mi() {
	let e = Promise.resolve();
	function t(t) {
		let n = e.then(t);
		return e = n.then(() => {}, () => {}), n;
	}
	async function n() {
		return (await chrome.storage.session.get(Oi))[Oi];
	}
	async function r(e) {
		let t = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		for (let n of t) n.id !== void 0 && chrome.tabs.sendMessage(n.id, {
			op: "tooltipWindowMode",
			active: e
		}, { frameId: 0 }).catch(() => {});
	}
	async function a() {
		await chrome.storage.session.remove(Oi), await r(!1);
	}
	function o(e, t) {
		let n = {
			op: t,
			instance: e.instance
		};
		return e.settingsPage ? chrome.runtime.sendMessage(n) : chrome.tabs.sendMessage(e.tabId, n, { documentId: e.documentId });
	}
	async function s(e) {
		e.mode === "pictureInPicture" ? await o(e.owner, "tooltipPipClose").catch(() => {}) : await chrome.windows.remove(e.windowId).catch(() => {});
	}
	async function c(e) {
		if (e?.mode !== "pictureInPicture" || await o(e.owner, "tooltipPipStatus").catch(() => !1)) return e;
		await a();
	}
	chrome.tabs.onRemoved.addListener((e) => {
		t(async () => {
			let t = await n();
			t?.mode === "pictureInPicture" && t.owner.tabId === e && await a();
		});
	}), chrome.tabs.onUpdated.addListener((e, r) => {
		r.status === "complete" && t(async () => {
			let t = await n();
			t?.mode === "pictureInPicture" && t.owner.tabId === e && await c(t);
		});
	}), chrome.storage.local.onChanged.addListener((e) => {
		if (!e["kosmore.settings"]) return;
		let r = An(e[Y].newValue), i = An(e[Y].oldValue);
		(r.enablePopOuts !== i.enablePopOuts || r.popOutMode !== i.popOutMode) && t(async () => {
			let e = await n();
			!e || r.enablePopOuts && r.popOutMode === (e.mode ?? "window") || (await s(e), await a());
		});
	});
	async function l(e, t, n = !1) {
		if (t.state !== "normal" && t.state !== "maximized") return;
		let r = t.state === "maximized", i = r ? e.outerSize : t;
		if (!i?.width || !i.height) return;
		let { width: a, height: o } = i;
		(n || a !== e.outerSize?.width || o !== e.outerSize.height || r !== !!e.maximized) && (e.outerSize = {
			width: a,
			height: o
		}, e.maximized = r, await chrome.storage.local.set({ [ki]: {
			width: a,
			height: o,
			resized: !0,
			...r && { maximized: r }
		} }), await chrome.storage.session.set({ [Oi]: e }));
	}
	chrome.windows.onRemoved.addListener((e) => {
		t(async () => {
			let t = await n();
			t && t.mode !== "pictureInPicture" && t.windowId === e && await a();
		});
	}), chrome.windows.onBoundsChanged.addListener((e) => {
		e.type === "popup" && t(async () => {
			let t = await n();
			t && t.mode !== "pictureInPicture" && t.windowId === e.id && !t.firstContentSize && await l(t, await chrome.windows.get(t.windowId).catch(() => e));
		});
	}), chrome.runtime.onMessage.addListener((e, o, u) => {
		if (o.id !== chrome.runtime.id || o.frameId !== 0 || !o.tab) return;
		let d = o.url?.startsWith("https://kosmora.io/"), f = o.url?.split("#")[0] === chrome.runtime.getURL("options.html"), p = o.url === chrome.runtime.getURL(ji);
		if (d && [
			"tooltipWindowStatus",
			"tooltipWindowOpen",
			"tooltipWindowSelect",
			"tooltipPipClosed"
		].includes(e?.op) || f && ["tooltipWindowOpen", "tooltipPipClosed"].includes(e?.op) || p && (e?.op === "tooltipWindowFrame" || e?.op === "tooltipWindowRemember")) return t(async () => {
			let t = await n();
			if (e.op === "tooltipPipClosed") {
				t?.mode === "pictureInPicture" && t.owner.instance === e.instance && t.owner.documentId === o.documentId && await a();
				return;
			}
			if (e.op === "tooltipWindowStatus") return !!await c(t);
			if (p) {
				if (!t || t.mode === "pictureInPicture" || t.windowId !== o.tab.windowId) return;
				if (!t.firstContentSize) {
					await l(t, await chrome.windows.get(t.windowId));
					return;
				}
				let [e, n] = await Promise.all([chrome.windows.get(t.windowId), chrome.tabs.get(o.tab.id)]), r = e.width && n.width ? Math.max(0, e.width - n.width) : 0, i = e.height && n.height ? Math.max(0, e.height - n.height) : 0, a = e.state === "normal" && e.width === t.outerSize?.width && e.height === t.outerSize?.height ? await chrome.windows.update(t.windowId, {
					width: t.firstContentSize.width + r,
					height: t.firstContentSize.height + i
				}) : e;
				delete t.firstContentSize, await l(t, a, !0);
				return;
			}
			let i = o.tab.id, u = o.documentId, d = f ? void 0 : {
				tabId: i,
				documentId: u,
				token: e.token
			};
			if (!u || d && typeof d.token != "string") throw Error("Card selection is unavailable.");
			if (t && f) {
				if (!e.instance && t.mode !== "pictureInPicture") return await chrome.windows.update(t.windowId, { focused: !0 }), !0;
				await s(t), await a(), t = void 0;
			}
			let m = !t;
			if (t) {
				if (e.instance) return !1;
				t.source = d;
			} else {
				if (e.op !== "tooltipWindowOpen") return !1;
				let n = await chrome.storage.local.get([
					Y,
					ki,
					Ai
				]), r = An(n[Y]);
				if (!f && (!r.enablePopOuts || r.popOutMode === "pictureInPicture" != (typeof e.instance == "string"))) throw Error("Pop-out settings have changed. Open the tooltip again.");
				let a = n[ki], o = a?.resized === !0 && Number.isInteger(a.width) && a.width > 0 && Number.isInteger(a.height) && a.height > 0, s = o ? a : {
					width: Math.max(1, Math.round(e.width)),
					height: Math.max(1, Math.round(e.height))
				}, l = n[Ai], p = typeof l == "number" && Number.isInteger(l) && l >= 20 && l <= 200 ? l : e.scale;
				if (typeof e.instance == "string") {
					if (t = {
						mode: "pictureInPicture",
						source: d,
						scale: p,
						owner: {
							tabId: i,
							documentId: u,
							...f && { settingsPage: !0 },
							instance: e.instance
						}
					}, !await c(t)) return !1;
				} else {
					let e = await chrome.windows.create({
						type: "popup",
						state: "normal",
						url: chrome.runtime.getURL(ji),
						width: s.width,
						height: s.height
					});
					if (e?.id === void 0) throw Error("Browser did not create a window.");
					t = {
						windowId: e.id,
						source: d,
						scale: p,
						outerSize: {
							width: e.width,
							height: e.height
						},
						...!o && { firstContentSize: s }
					}, o && a.maximized && (await chrome.windows.update(e.id, { state: "maximized" }), t.maximized = !0);
				}
			}
			try {
				m && await chrome.storage.local.set({ [Ai]: t.scale }), await chrome.storage.session.set({ [Oi]: t });
			} catch (e) {
				throw m && t.mode !== "pictureInPicture" && await chrome.windows.remove(t.windowId).catch(() => {}), e;
			}
			return m && await r(!0), !0;
		}).then((e) => u({ value: e }), (e) => u({ error: i(e) })), !0;
	});
}
zn(), v(), T(), Mi();
var Ni = new Di();
zr(), bi(), qn(pi()), chrome.runtime.onInstalled.addListener(() => {
	Nn(async () => {
		let e = (await chrome.storage.local.get(Y))[Y];
		if (e !== void 0 && (!e || typeof e != "object" || !("schemaVersion" in e) || e.schemaVersion !== 1)) return;
		let t = e, { salesPricingPolicies: n, hasHadPricingPolicy: r, highlightPolicies: i, hasHadHighlightPolicy: a, salesPricingFunctions: o } = jn(t);
		(t?.hasHadHighlightPolicy !== a || JSON.stringify(t.highlightPolicies) !== JSON.stringify(i) || JSON.stringify(t.salesPricingFunctions ?? []) !== JSON.stringify(o) || t?.hasHadPricingPolicy !== r || JSON.stringify(t?.salesPricingPolicies) !== JSON.stringify(n)) && await chrome.storage.local.set({ [Y]: {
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
var Pi = Promise.resolve();
chrome.runtime.onMessage.addListener((e, t, n) => !["collectionViewChange", "tradeNotesPin"].includes(e?.op) || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.tab || !t.url?.startsWith("https://kosmora.io/") ? !1 : (Nn(async () => {
	let t = await Mn();
	if (e.op === "collectionViewChange") Ge(t, e.change);
	else if (typeof e.pinned == "boolean") t.tradeNotesPinned = e.pinned;
	else throw Error("Invalid pin setting.");
	await Pn(t);
}).then(() => n({ ok: !0 }), (e) => n({
	ok: !1,
	error: i(e)
})), !0)), chrome.tabs.onZoomChange.addListener(({ tabId: e, newZoomFactor: t }) => {
	chrome.tabs.sendMessage(e, {
		op: "browserZoomChanged",
		zoom: t
	}).catch(() => {});
}), chrome.tabs.onRemoved.addListener((e) => {
	Pi = Pi.then(() => chrome.storage.session.remove([`${ce}${e}`, `${ue}${e}`])).catch(() => {});
}), chrome.action.onClicked.addListener(() => {
	chrome.runtime.openOptionsPage();
}), chrome.runtime.onMessage.addListener((e, t, n) => {
	if (t.id !== chrome.runtime.id || !zt(e)) return !1;
	let r = t.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), a = !!t.tab && t.url?.startsWith("https://kosmora.io/");
	if (e.op === "focusChoice" && a && t.frameId === 0) return Nn(async () => {
		let t = await Mn(), n = t.focusAccounts?.[e.accountKey];
		if (!(e.collected ? t.packOpeningsEnabled : t.fusionSettingsEnabled) || !n || !l(n, e.collected ? "alerts" : "enabled")) throw Error("Focus preference disabled.");
		if (e.collected) {
			let t = n.chases?.find((t) => o(t) === e.collected);
			if (!t) throw Error("Chase no longer exists.");
			t.collected = !0;
		} else e.goal && (n.goal = e.goal);
		await Pn(t);
	}).then(() => n({
		requestId: e.requestId,
		ok: !0
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
	})), !0;
	if (e.op === "setPackHistoryHeight" && a && t.frameId === 0) return Nn(async () => {
		let t = await Mn();
		t.packHistoryHeight = e.height, await Pn(t);
	}).then(() => n({
		requestId: e.requestId,
		ok: !0
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
	})), !0;
	if (e.op === "setTooltipScale" && a && t.frameId === 0) return Nn(async () => {
		let t = await Mn();
		if (e.view) {
			let { account: n, id: r } = e.view, i = t.collectionViews[n]?.views.find((e) => e.id === r);
			if (!t.collectionViewsEnabled || !i?.enabled || !i.tooltip?.enabled) throw Error("This collection view no longer uses custom tooltip settings.");
			i.tooltip.settings.tooltipUiScale = e.percent;
		} else t.tooltipUiScale = e.percent;
		await Pn(t);
	}).then(() => n({
		requestId: e.requestId,
		ok: !0
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
	})), !0;
	if (e.op === "checkRelease") return !r && !(a && t.frameId === 0) ? !1 : (Ni.check(r).then((t) => n({
		requestId: e.requestId,
		ok: !0,
		data: t
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
	})), !0);
	if (e.op === "browserZoom" && a && t.tab?.id !== void 0) return chrome.tabs.getZoom(t.tab.id).then((t) => n({
		requestId: e.requestId,
		ok: !0,
		data: t
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
	})), !0;
	if ((e.op === "popupState" || e.op === "popupActive" || e.op === "popupLayout" || e.op === "friendPopupState" || e.op === "friendPopupLayout") && (a || t.url === chrome.runtime.getURL("tooltip.html") && (e.op === "friendPopupState" || e.op === "friendPopupLayout")) && t.tab?.id !== void 0 && t.frameId === 0) {
		let r = e.op === "friendPopupState" || e.op === "friendPopupLayout", a = `${r ? ue : ce}${t.tab.id}`, o = Pi.then(async () => {
			let t = (await chrome.storage.session.get(a))[a], n = de(t), i = t && typeof t == "object" && "pinned" in t && typeof t.pinned == "boolean";
			if (!r && !i) {
				let e = de((await chrome.storage.local.get(le))[le]);
				n = {
					...n,
					pinned: e.pinned,
					position: e.position
				}, await chrome.storage.session.set({ [a]: n });
			}
			if (e.op === "popupState" || e.op === "friendPopupState") return n;
			if (e.op === "popupActive") return await chrome.storage.local.set({ [le]: {
				pinned: n.pinned,
				position: n.position
			} }), n;
			let o = e.change, s = e.op === "popupLayout" ? e.view : void 0;
			return o.tab !== void 0 && (n.tab = o.tab), o.pinned !== void 0 && (n.pinned = o.pinned), o.position && !s && (n.position = B(o.position)), await chrome.storage.session.set({ [a]: n }), !r && (o.pinned !== void 0 || o.position && !s) && await chrome.storage.local.set({ [le]: {
				pinned: n.pinned,
				position: n.position
			} }), (o.position || o.width !== void 0 || o.height !== void 0) && await Nn(async () => {
				let e = await Mn();
				if (s) {
					let t = e.collectionViews[s.account]?.views.find((e) => e.id === s.id);
					if (e.collectionViewsEnabled && t?.enabled && t.tooltip?.enabled) {
						let n = t.tooltip.settings;
						o.position && (n.popupPosition = B(o.position)), o.width !== void 0 && (n.popupWidth = Math.round(o.width)), o.height !== void 0 && (n.popupHeight = Math.round(o.height)), await Pn(e);
					}
				} else o.position && (e[r ? "friendTooltipPosition" : "popupPosition"] = B(o.position)), o.width !== void 0 && (e[r ? "friendTooltipWidth" : "popupWidth"] = Math.round(o.width)), o.height !== void 0 && (e[r ? "friendTooltipHeight" : "popupHeight"] = Math.round(o.height)), await Pn(e);
			}), n;
		});
		return Pi = o.then(() => {}, () => {}), o.then((t) => n({
			requestId: e.requestId,
			ok: !0,
			data: t
		}), (t) => n({
			requestId: e.requestId,
			ok: !1,
			error: i(t)
		})), !0;
	}
	return e.op === "openOptions" && a ? ((e.section ? chrome.tabs.create({ url: chrome.runtime.getURL("options.html#" + e.section) }) : chrome.runtime.openOptionsPage()).then(() => n({
		requestId: e.requestId,
		ok: !0,
		data: null
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: i(t)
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
		error: i(t)
	})), !0) : !1;
});

//# sourceMappingURL=background-2.8.0.js.map