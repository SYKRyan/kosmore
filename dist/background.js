// src/shared/sales-prices.ts
var e = {
	Common: 1,
	Uncommon: 1,
	Rare: 1,
	Epic: 20,
	Legendary: 100,
	Mythic: 500
}, t = 1000000n;
function n(e) {
	let n = e.match(/^(-?)(\d*)(?:\.(\d{0,6}))?$/);
	if (!n || !(n[2] || n[3])) return;
	let r = BigInt(n[2]) * t + BigInt((n[3] ?? "").padEnd(6, "0"));
	return n[1] ? -r : r;
}
function r(e) {
	let t = e.toLocaleString("en-US", {
		useGrouping: !1,
		maximumFractionDigits: 6
	});
	if (Number(t) === e) return n(t);
}
function i(e, t = 0) {
	return typeof e == "number" && Number.isFinite(e) && e > 0 && e >= t && r(e) !== void 0;
}
function a(e) {
	return e === 0 || i(e);
}
function o(e) {
	return typeof e == "number" && Number.isSafeInteger(e) && e >= 1;
}
function s(e) {
	if (typeof e != "number" || !Number.isFinite(e)) return;
	let t = n(String(e)), r = BigInt(2 ** 53 - 1);
	if (t !== void 0 && t >= -r && t <= r) return t;
}
function c(e) {
	return s(e) !== void 0;
}
var l = Object.keys({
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
function u(e) {
	return {
		...Object.fromEntries(l.map((t) => [t, e[t]])),
		collectionHighlightPolicy: e.collectionHighlightPolicy,
		collectionWarningThreshold: e.collectionWarningThreshold
	};
}
function d(e) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e) || !e.settings || typeof e.settings != "object") return;
	let t = {
		showCustomHighlights: !1,
		collectionShowHighlights: !1,
		collectionHighlightPolicy: "",
		...e.settings
	};
	if (typeof t.collectionHighlightPolicy == "string" && l.every((e) => typeof t[e] == "boolean") && a(t.collectionWarningThreshold)) return {
		enabled: e.enabled,
		settings: u(t)
	};
}
// src/shared/popup-layout.ts
var f = [
	"market",
	"history",
	"trade",
	"notes"
], p = {
	minWidth: 160,
	minHeight: 120
};
function m(e) {
	return f.some((t) => t === e);
}
var h = "kosmore.popup.", g = "kosmore.popupPin", _ = "kosmore.friendPopup.";
function v(e) {
	if (!e || typeof e != "object") return null;
	let t = e;
	return [t.left, t.top].every((e) => typeof e == "number" && Number.isFinite(e) && e >= 0 && e <= 1e5) ? {
		left: Math.round(t.left),
		top: Math.round(t.top)
	} : null;
}
function y(e) {
	if (!e || typeof e != "object") return {
		pinned: !1,
		position: null
	};
	let t = e;
	return {
		pinned: t.pinned === !0,
		position: v(t.position),
		...m(t.tab) ? { tab: t.tab } : {}
	};
}
function b(e, t = p) {
	if (!e || typeof e != "object" || Array.isArray(e)) return !1;
	let n = e;
	return Object.keys(n).every((e) => [
		"pinned",
		"position",
		"width",
		"height",
		"tab"
	].includes(e)) && (n.tab === void 0 || m(n.tab)) && (n.pinned === void 0 || typeof n.pinned == "boolean") && (n.position === void 0 || v(n.position) !== null) && (n.width === void 0 || Number.isFinite(n.width) && n.width >= t.minWidth && n.width <= 1200) && (n.height === void 0 || Number.isFinite(n.height) && n.height >= t.minHeight && n.height <= 1600);
}
// src/shared/collection-tooltip-settings.ts
var x = {
	enabled: "Enable card hover tooltips",
	tooltipTakesFocus: "Tooltip takes focus",
	closeTooltipWhenAddedToAlbum: "Close Unpinned Tooltips When Added to Album",
	applyCloseBehaviorToPinnedTooltips: "Also Close Pinned Tooltips",
	lockTooltipToBrowserZoom: "Lock to browser zoom",
	useOverlayButtonInsteadOfHover: "Use Overlay Button Instead of Hover",
	outsideClickClosesTooltipOnly: "Outside Click Closes Tooltip Only",
	fullScreenCenteredOnOpen: "Full Screen & Centered on Open"
}, S = {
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
		p.minWidth,
		1200
	],
	popupHeight: [
		"Tooltip height (px)",
		p.minHeight,
		1600
	]
}, C = Object.keys(x), w = Object.keys(S);
function T(e) {
	return {
		...Object.fromEntries([...C, ...w].map((t) => [t, e[t]])),
		popupPosition: v(e.popupPosition)
	};
}
function ee(e) {
	if (!e || typeof e != "object" || !("enabled" in e) || typeof e.enabled != "boolean" || !("settings" in e)) return;
	let t = e.settings;
	if (t && C.every((e) => typeof t[e] == "boolean") && (t.popupPosition === null || v(t.popupPosition)) && w.every((e) => {
		let [, n, r] = S[e];
		return Number.isInteger(t[e]) && t[e] >= n && t[e] <= r;
	})) return {
		enabled: e.enabled,
		settings: T(t)
	};
}
// src/shared/hotkeys.ts
var E = [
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
], D = [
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
], O = [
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
function k(e, t = !1) {
	return typeof e == "string" && (/^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2]))$/.test(e) || t && /^(Arrow(?:Up|Down|Left|Right)|Home|End)$/.test(e));
}
function A(e) {
	return `${e.ctrl}-${e.alt}-${e.shift}-${e.meta}-${e.code}`;
}
function j(e) {
	return e ? [
		...e.ctrl ? ["Ctrl"] : [],
		...e.alt ? ["Alt"] : [],
		...e.shift ? ["Shift"] : [],
		...e.meta ? ["Meta"] : [],
		e.code.replace(/^(Key|Digit)/, "").replace(/^Arrow/, "Arrow ")
	].join(" + ") : "Not set";
}
function te(e, t = {}, n = {}, r, i = {}, a = {}) {
	let o = /* @__PURE__ */ new Map(), s = ne([
		...E.map(({ id: t, label: n }) => ({
			label: n,
			shortcut: e[t]
		})),
		...D.map(({ id: e, label: n }) => ({
			label: `Pack Openings · ${n}`,
			shortcut: t[e]
		})),
		...O.map(({ id: e, label: t }) => ({
			label: `Hover Tooltip · ${t}`,
			shortcut: i[e]
		}))
	], o);
	if (s) return s;
	for (let e of /* @__PURE__ */ new Set([...Object.keys(n), ...Object.keys(a)])) {
		let t = Object.hasOwn(n, e) ? n[e] : {}, i = ne([...Object.entries(t).map(([t, n]) => ({
			label: r?.get(t) ?? `Pinned album ${t} (${e})`,
			shortcut: n
		})), ...(Object.hasOwn(a, e) ? a[e].views : []).map((e) => ({
			label: "Collection View · " + e.name,
			shortcut: e.shortcut
		}))], new Map(o));
		if (i) return i;
	}
}
function ne(e, t) {
	for (let { label: n, shortcut: r } of e) {
		if (!r) continue;
		let e = A(r), i = t.get(e);
		if (i) return `${i} and ${n} both use ${j(r)}. Choose a different shortcut or clear one.`;
		t.set(e, n);
	}
}
function re(e, t, n, r, i = {}) {
	if (!e || typeof e != "object") return {};
	let a = e, o = [
		...Object.values(n),
		...Object.values(r),
		...Object.values(i)
	].map(A);
	return Object.fromEntries(Object.entries(t).flatMap(([e, t]) => {
		if (!Object.hasOwn(a, e)) return [];
		let n = N(a[e], t.map((e) => ({
			id: e,
			label: e
		})), new Set(o));
		return Object.keys(n).length ? [[e, n]] : [];
	}));
}
function ie(e) {
	return N(e, E);
}
function M(e, t) {
	return N(e, D, new Set(Object.values(t).map(A)), !0);
}
function ae(e, t, n) {
	return N(e, O, new Set([...Object.values(t), ...Object.values(n)].map(A)), !0);
}
function N(e, t, n = /* @__PURE__ */ new Set(), r = !1) {
	let i = {};
	if (!e || typeof e != "object") return i;
	let a = e;
	for (let e of t) {
		let t = a[e.id];
		if (!t || typeof t != "object") continue;
		let o = t;
		if (!k(o.code, r) || ![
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
		}, c = A(s);
		n.has(c) || (n.add(c), i[e.id] = s);
	}
	return i;
}
// src/shared/collection-views.ts
var P = {
	1: "Only",
	hide: "Hide"
}, oe = {
	duplicates: {
		only: "Doubles",
		none: "Single copy"
	},
	questAll: P,
	quest: P,
	veil: P,
	fullArt: P,
	modified: P,
	numberOne: P,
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
}, se = [
	"Common",
	"Uncommon",
	"Rare",
	"Epic",
	"Legendary",
	"Mythic"
], F = {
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
}, ce = () => ({
	views: [],
	last: null
});
function le(e, t) {
	return Object.hasOwn(e, t) ? e[t] : ce();
}
function I(e) {
	let t = {};
	for (let n of Object.keys(F)) {
		let r = e[n];
		if (typeof r == "string" && r) {
			if (n === "rarity") {
				let e = se.filter((e) => r.split(",").includes(e));
				e.length && e.length < se.length && (t[n] = e.join(","));
			} else (n === "q" || ["domain", "family"].includes(n) && /^[\w.:-]{1,80}$/.test(r) || Object.hasOwn(oe[n] ?? {}, r)) && (t[n] = r);
		}
	}
	return t;
}
function L(e, t = !1) {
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
		let e = ce();
		for (let n of a.views) {
			if (!n || typeof n.id != "string" || !/^[\w-]{1,80}$/.test(n.id) || typeof n.name != "string" || !n.name.trim() || typeof n.enabled != "boolean" || typeof n.includeSearch != "boolean" || !n.filters || typeof n.filters != "object" || Array.isArray(n.filters) || e.views.some((e) => e.id === n.id)) {
				r();
				continue;
			}
			let i = I(n.filters);
			t && Object.keys(n.filters).some((e) => i[e] !== n.filters[e]) && r(), n.includeSearch || delete i.q;
			let a = {
				id: n.id,
				name: n.name.trim(),
				enabled: n.enabled,
				includeSearch: n.includeSearch,
				filters: i
			};
			if (n.icon !== void 0 && (typeof n.icon == "string" && /^[a-z0-9_]{1,100}$/.test(n.icon) ? a.icon = n.icon : r()), n.tooltip !== void 0) {
				let e = ee(n.tooltip);
				e ? a.tooltip = e : r();
			}
			if (n.overlays !== void 0) {
				let e = d(n.overlays);
				e ? a.overlays = e : r();
			}
			if (n.shortcut) {
				let e = n.shortcut;
				k(e.code) && [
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
function ue(e) {
	return te(e.hotkeys, e.packOpeningHotkeys, e.pinnedAlbumHotkeys, void 0, e.hoverTooltipHotkeys, e.collectionViews);
}
function R(e, t) {
	return JSON.stringify(e) === JSON.stringify(t);
}
function de(e, t, n) {
	let r = (e) => new Map(e.map((e) => [e.id, e])), i = r(e.views), a = r(t.views), o = r(n.views);
	for (let e of /* @__PURE__ */ new Set([...i.keys(), ...a.keys()])) {
		let t = i.get(e), n = a.get(e);
		if (!R(t, n)) {
			if (!R(o.get(e), t) && !R(o.get(e), n)) throw Error("This view changed in another tab. Reopen the editor to use the latest version.");
			n ? o.set(e, n) : o.delete(e);
		}
	}
	let s = (e) => e.views.map((e) => e.id), c = R(s(e), s(t)) ? s(n) : s(t), l = [.../* @__PURE__ */ new Set([...c, ...o.keys()])].flatMap((e) => o.has(e) ? [o.get(e)] : []), u = e.last === t.last ? n.last : t.last;
	return {
		views: l,
		last: l.some((e) => e.id === u) ? u : null
	};
}
function fe(e, t) {
	if (!e.collectionViewsEnabled) throw Error("Collection Views is off.");
	if ("pin" in t) {
		if (typeof t.pin != "boolean") throw Error("Invalid pin setting.");
		e.collectionViewsPinned = t.pin;
		return;
	}
	let n = t.account, r = L({ [n]: t.base }, !0)[n], i = L({ [n]: t.edited }, !0)[n], a = de(r, i, le(e.collectionViews, n));
	e.collectionViews = {
		...e.collectionViews,
		[n]: a
	};
	let o = ue(e);
	if (o) throw Error(o);
}
// src/kosmora/friends.ts
function pe(e) {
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
function me(e) {
	if (typeof e != "number" || !Number.isSafeInteger(e) || e < 0) throw Error("Kosmora returned an unfamiliar count.");
	return e;
}
function he(e) {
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
function ge(e) {
	let t = B(e);
	if (!Number.isFinite(Date.parse(t))) throw Error("Invalid sale date.");
	return t;
}
function _e(e) {
	return {
		veil: e.veil === !0,
		fullArt: !!e.fullArt
	};
}
function ve(e) {
	let t = z(e), n = he(t.subjectId), r = t.interest ? z(t.interest) : void 0, i = t.popularity ? z(t.popularity) : void 0;
	if (!Array.isArray(t.copies)) throw Error("Owned copies are unavailable.");
	let a = new Set((Array.isArray(t.trades) ? t.trades : []).flatMap((e) => e && typeof e == "object" && typeof e.copy == "string" ? [e.copy.toLowerCase()] : [])), o = null;
	try {
		o = pe(t.families);
	} catch {}
	return {
		subjectId: n,
		name: B(t.name),
		rarity: B(t.rarity),
		families: o,
		interested: r && typeof r.count == "number" ? me(r.count) : null,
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
				variant: _e(r),
				...typeof r.veil != "boolean" && !r.fullArt && { finishKnown: !1 },
				serial: typeof r.serial == "number" ? r.serial : void 0,
				...typeof r.numberOne == "boolean" && { numberOne: r.numberOne },
				acquiredAt: typeof r.acquired_at == "string" ? r.acquired_at : void 0
			};
		})
	};
}
function ye(e, t) {
	let n = z(z(e).prices), r = me(n.count);
	if (n.days !== 30) throw Error("The market reporting window changed. History is unavailable until the integration is updated.");
	if (!Array.isArray(n.sales)) throw Error("Market history is unavailable.");
	let i = n.sales.map((e) => {
		let n = z(e);
		return {
			auctionId: V(n.auctionId),
			price: H(n.price),
			soldAt: ge(n.soldAt),
			...n.numberOne === !0 && { numberOne: !0 },
			finish: t
		};
	});
	return {
		finish: t,
		count: r,
		days: me(n.days),
		median: r ? H(n.median) : null,
		low: r ? H(n.low) : null,
		high: r ? H(n.high) : null,
		sales: i,
		complete: i.length === r
	};
}
function be(e) {
	let t = z(e), n = V(t.id);
	return Array.isArray(t.cards) ? t.cards.map((e) => {
		let t = z(e), r = t.card ? z(t.card) : {};
		return {
			openingId: n,
			...typeof t.veil != "boolean" && !r.fullArt && { finishKnown: !1 },
			...typeof t.serial == "number" && Number.isSafeInteger(t.serial) && { serial: t.serial },
			slot: me(t.slot),
			subjectId: he(t.subjectId),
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
var xe = "kosmore.servicesConnectionChanged", U = (e) => typeof e == "string" && /^[1-9]\d{0,17}$/.test(e);
function Se(e) {
	let t = new URL(e.trim());
	if (t.protocol !== "https:" && !(t.protocol === "http:" && ["localhost", "127.0.0.1"].includes(t.hostname)) || t.username || t.password || t.search || t.hash || /[?#]/.test(e) || ["kosmora.io", "developers.kosmora.io"].includes(t.hostname)) throw Error("Use HTTPS, or use HTTP with localhost or 127.0.0.1 for local testing.");
	return t.origin + t.pathname.replace(/\/+$/, "").replace(/\/v1$/, "");
}
function Ce(e) {
	let { protocol: t, hostname: n } = new URL(e);
	return `${t}//${n}/*`;
}
function we(e) {
	if (e === "shiny") return "veil";
	if (e === "plain" || e === "fullart") return e;
	throw Error("Invalid card finish.");
}
function Te(e, t) {
	let n = z(e), r = z(n.card);
	if (r.id !== t) throw Error("Card ID mismatch.");
	let i = {};
	for (let e of [
		"plain",
		"shiny",
		"fullart"
	]) {
		let t = we(e), r = z(z(n.sales)[e]), a = z(r.last30Days), o = r.lastSale === null ? void 0 : z(r.lastSale), s = z(n.history)[e];
		if (!Array.isArray(s)) throw Error("Daily history unavailable.");
		i[t] = {
			finish: t,
			days: 30,
			count: me(a.count),
			complete: !1,
			sales: [],
			low: r.low === null ? null : H(r.low),
			median: a.median === null ? null : H(a.median),
			high: r.high === null ? null : H(r.high),
			...o && { lastSale: {
				price: H(o.price),
				soldAt: ge(o.at),
				finish: t,
				numberOne: o.numberOne === !0
			} },
			daily: s.map((e) => {
				let t = z(e);
				if (typeof t.day != "string" || !/^\d{4}-\d{2}-\d{2}$/.test(t.day)) throw Error("Invalid sales day.");
				return {
					day: t.day,
					count: me(t.count),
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
				finish: we(t.finish),
				price: H(t.price),
				...typeof t.bids == "number" && Number.isSafeInteger(t.bids) && t.bids >= 0 && { bids: t.bids },
				endsAt: ge(t.endsAt)
			};
		}),
		markets: i
	};
}
function Ee(e, t) {
	if (!Array.isArray(e)) throw Error("Open listings unavailable.");
	return e.map((e) => {
		let n = z(e);
		if (z(n.card).id !== t || typeof n.id != "string" || !/^[0-9a-f]{24}$/.test(n.id)) throw Error("Invalid listing.");
		return {
			id: n.id,
			finish: we(n.finish),
			startPrice: H(n.startPrice),
			...typeof n.price == "string" && /^\d+$/.test(n.price) && { price: n.price },
			...typeof n.bids == "number" && Number.isSafeInteger(n.bids) && n.bids >= 0 && { bids: n.bids },
			endsAt: ge(n.endsAt)
		};
	});
}
// src/shared/types.ts
var De = [
	"plain",
	"veil",
	"fullart"
], Oe = {
	plain: "Standard",
	veil: "Shiny",
	fullart: "Full art"
};
function W(e) {
	return e instanceof Error ? e.message : "The request failed. Please try again.";
}
// src/shared/sale-observations.ts
var ke = (e, t) => ({
	sold: e,
	total: t,
	percent: t ? Math.round(e / t * 100) : null
});
function Ae(e, t) {
	let n = 0, r = 0;
	for (let i of t) n += e[i].sold, r += e[i].total;
	return ke(n, r);
}
function G(e) {
	return e.fullArt ? "fullart" : e.veil === !0 ? "veil" : "plain";
}
// src/kosmora/my-listings.ts
var K = [
	"selling",
	"sold",
	"unsold"
], je = () => ({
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
var Me = (e) => /^cancel/i.test(e ?? "");
function Ne(e) {
	if (e === "expired" || Me(e)) return "unsold";
	if (e === "sold") return "sold";
	if (e === "open") return "selling";
}
function Pe(e) {
	let { state: t, endsAt: n } = e;
	if (typeof t != "string" || typeof n != "string" || !Number.isFinite(Date.parse(n))) return;
	let r = Ne(t);
	if (r) return {
		group: r,
		state: t,
		endsAt: n
	};
}
function Fe(e) {
	if (!e || typeof e != "object") return !1;
	let { copyId: t, outcome: n } = e;
	return (t !== void 0 || n !== void 0) && (t === void 0 || typeof t == "string" && q(t) === t) && (n === void 0 || !!n && typeof n == "object" && Pe({
		state: n.state,
		endsAt: n.endsAt
	})?.group === n.group && K.includes(n.group));
}
function Ie(e, t) {
	let n = t.copyId ?? e.copyId, r = e.group ?? Ne(e.state), i = r === "sold" || r === "unsold" ? void 0 : t.outcome;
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
function Le(e) {
	try {
		let t = z(e);
		return V(t.id), he(t.subjectId), ge(t.endsAt), H(t.startPrice), B(t.state), K.includes(t.group) && (t.copyId === void 0 || q(t.copyId) === t.copyId) && [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish));
	} catch {
		return !1;
	}
}
function Re(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return ze(t.limits) && Array.isArray(t.listings) && t.listings.every(Le) && [t.totals, t.counts].every((e) => e && K.every((t) => Number.isSafeInteger(e[t]) && e[t] >= 0)) && (t.startedAt === void 0 || Number.isFinite(t.startedAt) && t.startedAt >= 0) && Number.isFinite(t.fetchedAt) && t.fetchedAt >= 0;
}
function ze(e) {
	return !e || typeof e != "object" ? !1 : K.every((t) => {
		let n = e[t];
		return Number.isInteger(n) && n >= 1 && n <= 1e6;
	});
}
var Be = (e) => K.every((t) => e.counts[t] >= e.totals[t]);
function Ve(e, t = K) {
	let n = { ...e.limits };
	for (let r of t) if (e.counts[r] < e.totals[r] && (n[r] = Math.min(e.totals[r], Math.max(n[r] * 2, 50)), n[r] <= e.limits[r])) throw Error("Your listing history stopped before all auctions were returned.");
	return n;
}
// src/kosmora/listing-capture.ts
function He(e) {
	try {
		let t = z(e);
		return V(t.auctionId), typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0 && (t.startPrice === void 0 || H(t.startPrice) === t.startPrice) && (t.copyId === void 0 || q(t.copyId) === t.copyId);
	} catch {
		return !1;
	}
}
function Ue(e) {
	try {
		let t = z(e);
		return V(t.id) === t.id && (t.finish === void 0 || [
			"plain",
			"veil",
			"fullart"
		].includes(String(t.finish))) && he(t.subjectId) === t.subjectId && H(t.startPrice) === t.startPrice && (t.copyId === void 0 || q(t.copyId) === t.copyId) && typeof t.submittedAt == "number" && Number.isSafeInteger(t.submittedAt) && t.submittedAt > 0;
	} catch {
		return !1;
	}
}
// src/shared/sale-status.ts
var We = (e) => e === "plain" || e === "veil" || e === "fullart", Ge = (e) => "kosmore.saleStatus." + e, Ke = 864e5;
function qe(e) {
	return !!e && typeof e.auctionId == "string" && q(e.auctionId) === e.auctionId && (e.subjectId === void 0 || U(e.subjectId)) && (e.finish === void 0 || We(e.finish)) && (e.startPrice === void 0 || e.kind === "listed" && typeof e.startPrice == "string" && /^\d+$/.test(e.startPrice)) && (e.copyId === void 0 || q(e.copyId) === e.copyId) && (e.relistOf === void 0 || q(e.relistOf) === e.relistOf) && (e.kind === "listed" || e.kind === "canceled") && Number.isSafeInteger(e.at) && e.at > 0 && e.at <= Date.now();
}
function Je(e, t, n, r = Date.now()) {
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
	for (let [e, t] of Object.entries(i)) Math.max(t.listed ?? 0, t.canceled ?? 0) <= r - Ke && delete i[e];
	return i;
}
function Ye(e) {
	let t = new Set(e.auctionIds);
	return {
		at: e.at,
		until: e.at + Ke,
		count: t.size,
		auctionIds: t,
		finishes: e.finishes
	};
}
function Xe(e, t, n, r = Date.now(), i, a) {
	let o = Math.max(n?.at ?? 0, r - Ke), s = n?.count ?? 0, c = !1;
	for (let [l, u] of Object.entries(e)) {
		if (u.subjectId !== t || a && (u.finish ?? i?.finishes?.[l]) !== a) continue;
		let e = (u.listed ?? 0) > o, d = (u.canceled ?? 0) > o;
		if (u.listed !== void 0 && u.canceled === void 0 && n?.count === 0 && !n.auctionIds && u.listed >= n.at - 3e5 && u.listed > r - Ke && (!i || u.listed >= i.at || i.auctionIds?.has(l))) return !0;
		if (e || d) {
			if (c = !0, e && u.canceled === void 0) return !0;
			d && (n?.auctionIds ? n.auctionIds.has(l) : !e) && s--;
		}
	}
	return c ? s > 0 : void 0;
}
// src/shared/messages.ts
var Ze = (e) => typeof e == "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(e);
function Qe(e) {
	if (!e || typeof e != "object") return !1;
	let t = e;
	return Ze(t.requestId) && (t.op === "listingCopiesObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && /^[1-9]\d{0,17}$/.test(t.subjectId) && t.copies && Number.isSafeInteger(t.copies.at) && t.copies.at > 0 && t.copies.at <= Date.now() && (t.copies.finishes === void 0 || t.copies.finishes !== null && typeof t.copies.finishes == "object" && Object.entries(t.copies.finishes).every(([e, t]) => q(e) === e && We(t))) && Array.isArray(t.copies.auctionIds) && t.copies.auctionIds.every((e) => typeof e == "string" && q(e) === e) || t.op === "listingObserved" && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && t.subjectId === "0" && Array.isArray(t.rows) && (t.saveHistory === void 0 || typeof t.saveHistory == "boolean") && t.rows.length <= 500 && t.rows.every(Le) || [
		"listingCache",
		"listingSavedPrice",
		"listingAccountVerified",
		"listingInvalidate",
		"listingHistory",
		"listingRecord",
		"listingMetadata"
	].includes(t.op) && "accountKey" in t && "subjectId" in t && /^[a-z0-9_]{1,24}$/.test(t.accountKey) && typeof t.subjectId == "string" && /^\d+$/.test(t.subjectId) && (t.op !== "listingRecord" || Array.isArray(t.records) && t.records.length <= 500 && t.records.every(Ue) && (t.changes === void 0 || Array.isArray(t.changes) && t.changes.length <= 500 && t.changes.every(qe)) && (t.receipts === void 0 || Array.isArray(t.receipts) && t.receipts.length <= 500 && t.receipts.every(He))) && (t.op !== "listingMetadata" || Array.isArray(t.metadata) && t.metadata.length <= 100 && t.metadata.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] == "string" && q(e[0]) === e[0] && Fe(e[1]))) && (t.op !== "listingHistory" || ["more", "refresh"].includes(t.mode) && (t.limits === void 0 || ze(t.limits))) || t.op === "listingCancel" && Ze(t.target) || t.op === "openOptions" && (t.section === void 0 || t.section === "stat-boxes") || [
		"sessions",
		"popupState",
		"popupActive",
		"friendPopupState",
		"browserZoom",
		"checkRelease"
	].includes(t.op) || (t.op === "popupLayout" && b(t.change) || t.op === "setTooltipScale" && Number.isInteger(t.percent) && t.percent >= 20 && t.percent <= 200) && (t.view === void 0 || typeof t.view?.account == "string" && /^[a-z0-9_]{1,24}$/.test(t.view.account) && typeof t.view.id == "string" && /^[\w-]{1,80}$/.test(t.view.id)) || t.op === "friendPopupLayout" && b(t.change, {
		minWidth: 240,
		minHeight: 160
	}) || (t.op === "albums" || t.op === "families") && Number.isInteger(t.tabId) && t.tabId >= 0 && /^[a-z0-9_]{1,24}$/.test(t.accountKey));
}
// src/shared/highlight-colors.ts
var $e = "#42EFDC", et = {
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
function tt(e) {
	return typeof e == "string" && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(e);
}
// src/shared/expression-values.ts
var J = 1000000n;
function nt(e, t) {
	if (!t) throw Error("Division by zero.");
	let n = e < 0n == t < 0n, r = (e) => e < 0n ? -e : e, i = (r(e) + r(t) / 2n) / r(t);
	return n ? i : -i;
}
new Map(Object.keys(e).map((e) => ["Card.Is" + e, e]));
var rt = {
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
var it = (e) => e.reduce((e, t) => e + t, 0n), at = {
	...Object.fromEntries(Object.entries(et).map(([e, t]) => [e, {
		args: [],
		result: "text",
		description: "Return " + t + ".",
		run: () => t
	}])),
	Percentage: {
		args: ["decimal", "decimal"],
		result: "decimal",
		description: "Percentage(partialValue, totalValue) returns the partial value as a percent of the total.",
		run: ([e, t]) => nt(e * 100n * J, t)
	},
	Sum: Y("Add the supplied numbers.", it, !0),
	Avg: Y("Arithmetic mean of the supplied numbers.", (e) => nt(it(e), BigInt(e.length)), !0),
	Min: Y("Smallest supplied number.", (e) => e.reduce((e, t) => e < t ? e : t), !0),
	Max: Y("Largest supplied number.", (e) => e.reduce((e, t) => e > t ? e : t), !0),
	Round: Y("Round to the nearest whole number, ties away from zero.", ([e]) => nt(e, J) * J),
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
function ot(e) {
	return !e.trim() || e.startsWith("//");
}
function st(e) {
	return [...e.matchAll(/\s+|\/\/[^\r\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|(?<unfinished>"(?:\\.|[^"\\\n])*\\?|'(?:\\.|[^'\\\n])*\\?)|\d+(?:\.\d+)?|[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*|&&|\|\||==|!=|>=|<=|./gs)].map((e) => ({
		text: e[0],
		at: e.index,
		unfinished: !!e.groups?.unfinished
	}));
}
// src/shared/pricing-functions.ts
function ct(e) {
	if (!Array.isArray(e)) throw Error("Expected a list of pricing functions.");
	let t = /* @__PURE__ */ new Set();
	return e.map((e) => {
		if (!e || typeof e.name != "string" || !/^[A-Za-z_]\w*$/.test(e.name) || e.name in at || e.name in rt || /^(if|else|return|true|false|null|Card|CurrentPrice)$/.test(e.name)) throw Error("Use a callable function name distinct from built-in names and keywords.");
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
function lt(e) {
	let t = /* @__PURE__ */ new Map();
	if (!Array.isArray(e)) return {
		definitions: ct(e),
		names: t
	};
	let n = new Set(e.map((e) => e?.name));
	for (let e of [
		"Percentage",
		"ClearAll",
		...Object.keys(et)
	]) {
		if (!n.has(e)) continue;
		let r = 2;
		for (; n.has(e + "_" + r);) r++;
		t.set(e, e + "_" + r);
	}
	return {
		definitions: ct(t.size ? e.map((e) => typeof e?.source == "string" ? {
			...e,
			name: t.get(e.name) ?? e.name,
			source: ut(e.source, t, !0)
		} : e) : e),
		names: t
	};
}
function ut(e, t, n = !1) {
	if (!t.size) return e;
	let r = st(e), i = "", a = "";
	for (let e = r.length - 1; e >= 0; e--) {
		let o = r[e];
		if (ot(o.text)) continue;
		let s = o.text;
		i !== "(" || n && a !== ")" || (o.text = t.get(s) ?? s), a = i, i = s;
	}
	return r.map((e) => e.text).join("");
}
function dt(e, t, n = !1) {
	return t.size ? {
		...e,
		rules: e.rules.map((e) => e.expression ? {
			...e,
			expression: {
				...e.expression,
				source: ut(e.expression.source, t, n)
			}
		} : e)
	} : e;
}
// src/shared/pricing-policies.ts
var ft = {
	FullArt: 1e5,
	Shiny: 5e3,
	NumberOne: 5e3
};
function pt(e, t = e.find((e) => e.enabled !== !1 && e.isDefault)?.id) {
	return e.some((e) => e.enabled !== !1 && e.id === t) || (t = e.find((e) => e.enabled !== !1)?.id), e.map((e) => ({
		...e,
		isDefault: e.id === t
	}));
}
var mt = "first-use", ht = "kosmore-example-policy", gt = "Example Policy";
function _t(e, t, n = mt) {
	if (n === "first-use" && (t || e.length > 0) || e.some((e) => e.id === ht || e.name.toLowerCase() === gt.toLowerCase())) return e;
	let r = {
		id: ht,
		name: gt,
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
	return pt([...e, r]);
}
function vt() {
	return {
		id: "kosmore-highlight-example",
		name: "Example Policy",
		isDefault: !0,
		description: "Highlight shiny cards using the policy’s default color.",
		defaultColor: $e,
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
function yt(e) {
	if (!Array.isArray(e)) return [];
	let t = /* @__PURE__ */ new Set();
	return e.filter((e) => !e || typeof e.id != "string" || !e.id.trim() || t.has(e.id) || typeof e.name != "string" || !e.name.trim() ? !1 : (t.add(e.id), !0));
}
function bt(t, n = !1) {
	return pt(yt(t).map((t) => ({
		id: t.id,
		name: t.name.trim(),
		...typeof t.description == "string" && t.description.trim() && { description: t.description.trim() },
		isDefault: t.isDefault === !0,
		...t.enabled === !1 && { enabled: !1 },
		...n && { defaultColor: tt(t.defaultColor) ? t.defaultColor : "#42EFDC" },
		...!n && t.minimums && typeof t.minimums == "object" ? { minimums: Object.fromEntries(Object.entries(t.minimums).filter(([t, n]) => (Object.hasOwn(e, t) || Object.hasOwn(ft, t)) && i(n, Object.hasOwn(e, t) ? e[t] : 0))) } : {},
		rules: yt(t.rules).map((e) => ({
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
var xt = [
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
		read: (e) => St(e)
	}
];
function St(e) {
	if (!e.saleRates) return {
		value: "—",
		title: "Loading card details…"
	};
	let t = Ae(e.saleRates, e.finishes), n = `${De.filter((t) => e.finishes.includes(t)).map((t) => {
		let n = e.saleRates[t];
		return `${Oe[t]}: ${n.total ? `${n.sold} of ${n.total} sold` : "none observed"}`;
	}).join(" · ")}. Estimated from locally cached sales, unsold outcomes and open auctions over 30 days. Cached snapshots may be stale.`;
	return t.percent === null ? {
		value: "—",
		title: n
	} : {
		value: `${t.percent}% · ${t.total}`,
		title: n
	};
}
var Ct = () => xt.map(({ id: e }) => ({
	id: e,
	enabled: !0
}));
function wt(e) {
	if (!Array.isArray(e)) return Ct();
	let t = new Map(xt.map((e) => [e.id, e])), n = /* @__PURE__ */ new Set(), r = [];
	for (let i of e) {
		if (!i || typeof i != "object") continue;
		let { id: e, enabled: a } = i;
		e && t.has(e) && !n.has(e) && (n.add(e), r.push({
			id: e,
			enabled: typeof a != "boolean" || a
		}));
	}
	return [...r, ...Ct().filter((e) => !n.has(e.id))];
}
function Tt(e, t = "per friend") {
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
var X = "kosmore.settings", Et = () => ({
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
	salesCustomMinimums: { ...e },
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
	stats: Ct(),
	hotkeys: {},
	packOpeningHotkeys: {},
	hoverTooltipHotkeys: {},
	pinnedAlbums: {},
	pinnedAlbumHotkeys: {}
});
function Dt(t) {
	let n = Et();
	if (!t || typeof t != "object") return n;
	let r = t;
	if (r.schemaVersion !== 1) return n;
	r.popOutMode === "pictureInPicture" && (n.popOutMode = r.popOutMode), n.collectionViews = L(r.collectionViews), n.salesPricingPolicies = bt(r.salesPricingPolicies), n.highlightPolicies = bt(r.highlightPolicies, !0), n.hasHadHighlightPolicy = r.hasHadHighlightPolicy === !0 || n.highlightPolicies.length > 0;
	for (let e of [
		"packHighlightPolicy",
		"collectionHighlightPolicy",
		"albumsHighlightPolicy",
		"fusionPreviewHighlightPolicy",
		"fusionResultsHighlightPolicy"
	]) typeof r[e] == "string" && n.highlightPolicies.some((t) => t.id === r[e] && t.enabled !== !1) && (n[e] = r[e]);
	if (r.salesPricingFunctions !== void 0) try {
		let { definitions: e, names: t } = lt(r.salesPricingFunctions);
		n.salesPricingFunctions = e, t.size && (n.highlightPolicies = n.highlightPolicies.map((e) => dt(e, t, !0))), t.size && (n.salesPricingPolicies = n.salesPricingPolicies.map((e) => dt(e, t, !0)));
	} catch {}
	if (n.hasHadPricingPolicy = r.hasHadPricingPolicy === !0 || n.salesPricingPolicies.length > 0, n.stats = wt(r.stats), n.hotkeys = ie(r.hotkeys), n.packOpeningHotkeys = M(r.packOpeningHotkeys, n.hotkeys), n.hoverTooltipHotkeys = ae(r.hoverTooltipHotkeys, n.hotkeys, n.packOpeningHotkeys), n.popupPosition = v(r.popupPosition), n.friendTooltipPosition = v(r.friendTooltipPosition), Array.isArray(r.familyBlacklist) && r.familyBlacklist.every((e) => typeof e == "string")) try {
		n.familyBlacklist = Tt(r.familyBlacklist, "in the family blacklist");
	} catch {}
	typeof r.enabled == "boolean" && (n.enabled = r.enabled);
	for (let e of /* @__PURE__ */ "disableHoverTooltipInPulsar.disableCardOverlaysInPulsar.disableHoverTooltipInVortex.disableHoverTooltipOnFullArts.disableHoverTooltipOnUserProfiles.disableHoverTooltipInTomes.disableCardOverlaysInVortex.disableCardOverlaysOnFullArts.disableCardOverlaysOnUserProfiles.disableCardOverlaysInTomes.useOverlayButtonInsteadOfHover.tooltipTakesFocus.outsideClickClosesTooltipOnly.fullScreenCenteredOnOpen.lockTooltipToBrowserZoom.enablePopOuts.lockFriendTooltipToBrowserZoom.socialEnabled.socialRemindersMasterEnabled.profileRemindersEnabled.profileRemindersPinned.socialRemindersEnabled.socialRemindersPinned.tradeRemindersEnabled.showTradeFamilyBadges.showTradePossibleInterest.tradeRaritySymbols.showTradeNotes.tradeNotesPinned.showTradeFamilyOverlay.showVortexFamilyOverlay.collectionViewsEnabled.collectionViewsRestore.collectionViewsControls.collectionViewsCreate.collectionViewsUpdate.collectionViewsEdit.collectionViewsHotkeys.collectionViewsAnywhere.collectionViewsPinned.fusionSettingsEnabled.fusionShowPriceWarning.fusionReviewOverlayButton.fusionReviewOverlayButtonDisableWhenPoppedOut.fusionReviewOutsideClickOnly.fusionReviewOutsideClickOnlyDisableWhenPoppedOut.familyImpactOverlaysEnabled.useFamilyBlacklist.showSalesFamilyOverlay.friendTooltipEnabled.hotkeysEnabled.navigationHotkeysEnabled.hoverTooltipHotkeysEnabled.packOpeningsEnabled.packOpeningHotkeysEnabled.anyKeyDismissesFoundPack.autoSkipOpening.autoDismissFoundPack.showRemainingPackCount.packShowPriceWarning.packWarningOmitMythic.showCustomHighlights.packShowHighlights.collectionShowHighlights.albumsShowHighlights.fusionPreviewShowHighlights.fusionResultsShowHighlights.showPriceWarning.collectionShowPriceWarning.collectionWarningOmitMythic.albumsShowPriceWarning.albumsWarningOmitMythic.cardOverlaysEnabled.showAuctionBidCounts.highlightLowestListings.warnUndercutListings.salesOverlaysEnabled.showSalesLastSale.salesLastSaleSetsPrice.showSalesMedian.salesMedianSetsPrice.useMedianOverlayPrice.showSalesLowestListing.salesLowestListingSetsPrice.showSalesMyLastListing.salesMyLastListingSetsPrice.salesDiscountEnabled.salesCustomPricingEnabled.salesCustomMinimumsEnabled.salesQuickPricesEnabled.statBoxesEnabled.pinnedAlbumsEnabled".split(".")) typeof r[e] == "boolean" && (n[e] = r[e]);
	for (let e of [
		"salesLastSaleAdjustment",
		"salesMedianAdjustment",
		"salesLowestListingAdjustment",
		"salesMyLastListingAdjustment"
	]) c(r[e]) && (n[e] = r[e]);
	for (let e of [
		"fusionWarningThreshold",
		"packWarningThreshold",
		"collectionWarningThreshold",
		"albumsWarningThreshold"
	]) a(r[e]) && (n[e] = r[e]);
	i(r.salesDiscountAmount, 1) && (n.salesDiscountAmount = r.salesDiscountAmount), r.salesDiscountMode === "percent" && (n.salesDiscountMode = "percent"), o(r.salesDiscountThreshold) && (n.salesDiscountThreshold = r.salesDiscountThreshold), Array.isArray(r.salesQuickPrices) && (n.salesQuickPrices = r.salesQuickPrices.filter((e) => i(e)));
	for (let t of Object.keys(e)) {
		let a = r.salesCustomMinimums?.[t];
		i(a, e[t]) && (n.salesCustomMinimums[t] = a);
	}
	typeof r.closeTooltipWhenAddedToAlbum == "boolean" && (n.closeTooltipWhenAddedToAlbum = r.closeTooltipWhenAddedToAlbum), typeof r.applyCloseBehaviorToPinnedTooltips == "boolean" && (n.applyCloseBehaviorToPinnedTooltips = r.applyCloseBehaviorToPinnedTooltips), typeof r.showSaleHistoryOverlay == "boolean" && (n.showSaleHistoryOverlay = r.showSaleHistoryOverlay), typeof r.showLastSalePriceOverlay == "boolean" && (n.showLastSalePriceOverlay = r.showLastSalePriceOverlay), typeof r.showActiveAuctionsOverlay == "boolean" && (n.showActiveAuctionsOverlay = r.showActiveAuctionsOverlay), typeof r.showLowestListingPriceOverlay == "boolean" && (n.showLowestListingPriceOverlay = r.showLowestListingPriceOverlay), typeof r.showOnSaleOverlay == "boolean" && (n.showOnSaleOverlay = r.showOnSaleOverlay), typeof r.showFriendInterestOverlay == "boolean" && (n.showFriendInterestOverlay = r.showFriendInterestOverlay), typeof r.showQuestOverlay == "boolean" && (n.showQuestOverlay = r.showQuestOverlay), typeof r.showFusionFamilyOverlay == "boolean" && (n.showFusionFamilyOverlay = r.showFusionFamilyOverlay), typeof r.hoverDelayMs == "number" && Number.isFinite(r.hoverDelayMs) && (n.hoverDelayMs = Math.min(2e3, Math.max(100, Math.round(r.hoverDelayMs))));
	for (let [e, t, i] of [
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
			p.minWidth,
			1200
		],
		[
			"tooltipUiScale",
			20,
			200
		],
		[
			"popupHeight",
			p.minHeight,
			1600
		]
	]) {
		let a = r[e];
		typeof a == "number" && Number.isFinite(a) && (n[e] = Math.min(i, Math.max(t, Math.round(a))));
	}
	if (r.pinnedAlbums && typeof r.pinnedAlbums == "object") for (let [e, t] of Object.entries(r.pinnedAlbums)) /^[a-z0-9_]{1,24}$/.test(e) && Array.isArray(t) && Object.defineProperty(n.pinnedAlbums, e, {
		enumerable: !0,
		configurable: !0,
		writable: !0,
		value: [...new Set(t.filter((e) => typeof e == "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(e)))].slice(0, 200)
	});
	return n.pinnedAlbumHotkeys = re(r.pinnedAlbumHotkeys, n.pinnedAlbums, n.hotkeys, n.packOpeningHotkeys, n.hoverTooltipHotkeys), n;
}
function Ot(e) {
	let t = Dt(e);
	return t.hasHadHighlightPolicy || (t.highlightPolicies = [vt()]), t.hasHadHighlightPolicy = !0, t.salesPricingPolicies = _t(t.salesPricingPolicies, t.hasHadPricingPolicy), t.hasHadPricingPolicy ||= t.salesPricingPolicies.length > 0, t;
}
async function kt() {
	return Ot((await chrome.storage.local.get(X))[X]);
}
function At(e) {
	return navigator.locks.request(X, e);
}
async function jt(e) {
	let t = Ot(e);
	return await chrome.storage.local.set({ [X]: t }), t;
}
// src/shared/listing-cache.ts
var Mt = "kosmore.myListingPrices", Nt = "kosmore.listingHistory.", Pt = (e) => e > 0 && Date.now() - e < 3e5, Ft = (e, t) => K.every((n) => e.counts[n] >= e.totals[n] || e.limits[n] >= t[n]), It = () => new DOMException("Listing lookup canceled.", "AbortError");
function Lt(e, t) {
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
var Rt = class {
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
			let i = Ge(e), a = (await this.local.get(i))[i];
			if (!a && !t.length && !r?.auctionIds.length) return;
			let o = new Set(t.filter((e) => !e.subjectId || !e.finish).map((e) => e.auctionId)), s = [...n];
			if (o.size) for (let [e, t] of Object.entries(a?.copies ?? {})) for (let n of t.auctionIds) o.has(n) && s.push({
				id: n,
				subjectId: e,
				finish: t.finishes?.[n]
			});
			let c = Je(a?.changes ?? {}, t, s), l = new Set(Object.values(c).map((e) => e.subjectId)), u = { ...a?.copies };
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
		if (r && Ue(r.latest) && r.latest.subjectId === n) {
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
			Le(e?.listing) && e.listing.subjectId === n && i.listings.push(this.serverRow(e.listing));
		}
		return i;
	}
	async readTracked(e, t) {
		let n = t.map((t) => this.key(e, t)), r = await this.local.get(n), i = n.some((e) => r[e] === void 0) ? await (this.legacyIndex ??= this.local.get(Mt).then((e) => e[Mt]).catch(() => {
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
				let t = n.get(e.id.toLowerCase()), r = t ? Ie(e, t) : e;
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
				let a = o[i], l = t.get(c).map((e) => this.serverRow(e)), u = Lt(a.listings, l), d = a.listings[0], f = !d || l.some((e) => e.id === d.id) && n >= (d.submittedAt ?? a.checkedAt), p = f ? l[0]?.id ?? d?.id : d.id, m = u.findIndex((e) => e.id === p);
				m > 0 && u.unshift(...u.splice(m, 1)), s[this.key(e, c)] = this.saveState(a, u, r, f ? Math.max(n, a.checkedAt) : a.checkedAt);
			}
			i.throwIfAborted(), await this.local.set(s);
		});
	}
	async history(e, t, n, r, i, a) {
		let o = Date.now(), s = await this.batch(e);
		i.throwIfAborted();
		let c = n === "refresh", l = s && Pt(s.fetchedAt) ? s : void 0, u = c ? {
			selling: 180,
			sold: 180,
			unsold: 180
		} : a ?? (l ? Ve(l) : je()), d = await this.ensure(e, u, r, i, c || !!s && !l);
		if (c && K.some((e) => d.counts[e] < Math.min(d.totals[e], 180))) throw Error("Your listing history stopped before the newest auctions were returned.");
		let f = /* @__PURE__ */ new Map(), p = Be(d) && (!c || d.listings.length <= 180);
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
			let t = Nt + e, n = await this.session.get(t);
			Re(n[t]) && await this.session.set({ [t]: {
				...n[t],
				fetchedAt: 0
			} });
		});
	}
	async saveBatch(e, t, n) {
		await this.write(async () => {
			if (this.epochs.get(e) !== n) return;
			let r = await this.session.get(null), i = Nt + e, a = Object.keys(r).filter((e) => e.startsWith(Nt)), o = JSON.stringify(t).length * 2;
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
		let t = Nt + e, n = (await this.session.get(t))[t];
		return Re(n) ? n : void 0;
	}
	async ensure(e, t, n, r, i = !1) {
		for (r.throwIfAborted(), this.epochs.has(e) || this.epochs.set(e, 0);;) {
			let a = this.epochs.get(e);
			if (!i) {
				let n = await this.batch(e);
				if (r.throwIfAborted(), n && Pt(n.fetchedAt) && Ft(n, t)) return n;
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
					if (!i || !Re(i)) throw Error("Your listing history is unavailable.");
					n.controller.signal.throwIfAborted(), i = {
						...i,
						startedAt: t
					};
					let o = await this.batch(e);
					if (o && i.fetchedAt <= o.fetchedAt && (i = {
						...i,
						fetchedAt: o.fetchedAt + 1
					}), o && Pt(o.fetchedAt)) {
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
			if (r.throwIfAborted(), Ft(s, t)) return s;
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
				o() && i(It());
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
function zt(e) {
	let t = new Rt(chrome.storage.local, chrome.storage.session);
	chrome.runtime.onMessage.addListener((n, r, i) => r.id !== chrome.runtime.id || r.tab?.id === void 0 || r.frameId !== 0 || !r.url?.startsWith("https://kosmora.io/") || !Qe(n) || n.op !== "listingCache" && n.op !== "listingSavedPrice" && n.op !== "listingAccountVerified" && n.op !== "listingRecord" && n.op !== "listingCopiesObserved" && n.op !== "listingObserved" ? !1 : ((async () => {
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
				Ue(n) ? c.push(n) : l.push({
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
// src/listing-history-store.ts
var Bt = () => ({
	cursor: 0,
	uploaded: 0,
	erasedAt: 0
}), Vt = 2 ** 53 - 1, Z = (e) => "local:" + e;
function Q(e) {
	return new Promise((t, n) => {
		e.onsuccess = () => t(e.result), e.onerror = () => n(e.error);
	});
}
var Ht = class {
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
			await Q(e.index("auction").getKey([t, n])) || await Q(e.add({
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
			let o = r ? await Q(a.get(r)) : void 0, s = o?.generation === void 0 ? void 0 : JSON.stringify([r, o.generation]);
			if (await this.insert(i, Z(e), t, !1, s), !n.length) return;
			let c = "receipts:" + e, l = await Q(a.get(c)) ?? /* @__PURE__ */ new Map();
			for (let e of n) l.has(e.auctionId) || l.set(e.auctionId, e.submittedAt);
			await Q(a.put(l, c));
		});
	}
	resolveReceipts(e, t) {
		return this.transaction("readwrite", async (n, r) => {
			let i = "receipts:" + e, a = await Q(r.get(i)), o = [];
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
			return o.length && (await this.insert(n, Z(e), o), await Q(r.put(a, i))), o;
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
		if (await this.transaction("readonly", (e, n) => Q(n.get(t)))) return;
		let n = await chrome.storage.local.get(null), r = "kosmore.listingRecord." + e + ".", i = [];
		function a(e, t) {
			if (!t || typeof t != "object") return;
			let n = {
				...t,
				subjectId: e
			};
			Ue(n) && i.push(n);
		}
		for (let [e, t] of Object.entries(n)) {
			if (!e.startsWith(r) || !t || typeof t != "object") continue;
			let n = e.slice(r.length);
			if ("latest" in t && a(n, t.latest), "listings" in t && Array.isArray(t.listings)) for (let e of t.listings) a(n, e);
		}
		let o = n[Mt];
		for (let [t, n] of Object.entries(o?.entries ?? {})) t.startsWith(e + ":") && a(t.slice(e.length + 1), n?.listing);
		await this.transaction("readwrite", async (n, r) => {
			await Q(r.get(t)) || (await this.insert(n, Z(e), i, !0), await Q(r.put(!0, t)));
		});
	}
	async knownSubjects(e, t, n) {
		return await this.importVerified(e), this.transaction("readonly", async (r, i) => {
			let a = await Q(i.get("cutoff:" + e)) ?? 0, o = [Z(e), ...t ? [t] : []], s = [];
			for (let { auctionId: e, relistOf: t, copyId: i } of n) for (let n of o) {
				let o;
				if (o = await Q(r.index("auction").get([n, t ?? e])), (!o || o.submittedAt <= a) && i) {
					let e = IDBKeyRange.bound([
						n,
						i,
						a + 1
					], [
						n,
						i,
						Vt
					]);
					o = (await Q(r.index("copy").openCursor(e, "prev")))?.value;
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
			let a = await Q(i.get("cutoff:" + e)) ?? 0;
			return (await Promise.all([Z(e), ...t ? [t] : []].map(async (e) => {
				let t = IDBKeyRange.bound([
					e,
					n,
					a + 1
				], [
					e,
					n,
					Vt,
					[]
				]);
				return (await Q(r.index("latest").openCursor(t, "prev")))?.value;
			}))).filter((e) => !!e).sort((e, t) => t.submittedAt - e.submittedAt || (e.id < t.id ? 1 : e.id > t.id ? -1 : 0))[0];
		});
	}
	state(e) {
		return this.transaction("readonly", async (t, n) => await Q(n.get(e)) ?? Bt());
	}
	pending(e, t) {
		return this.transaction("readonly", (n) => Q(n.index("outbox").getAll(IDBKeyRange.bound([Z(e), t + 1], [Z(e), Vt]), 40)));
	}
	acknowledge(e, t, n) {
		return this.transaction("readwrite", async (r, i) => {
			let a = await Q(i.get(e));
			a?.generation === t && await Q(i.put({
				...a,
				uploaded: Math.max(a.uploaded, n)
			}, e));
		});
	}
	apply(e, t, n) {
		return this.transaction("readwrite", async (r, i) => {
			let a = await Q(i.get(e)) ?? Bt();
			if (a.generation !== void 0 && n.generation < a.generation) return !1;
			let o = a.generation !== n.generation;
			if (!o && a.cursor > n.cursor) return !1;
			if (o && n.erasedAt) {
				let o = r.index("outbox");
				for (let r of [e, Z(t)]) {
					let t = IDBKeyRange.bound([r, 0], [r, Vt]), i = o.openCursor(t);
					await new Promise((t, o) => {
						i.onerror = () => o(i.error), i.onsuccess = () => {
							let o = i.result;
							o ? ((r === e || o.value.legacy || a.generation !== void 0 && o.value.epoch === JSON.stringify([e, a.generation]) || o.value.submittedAt <= n.erasedAt) && o.delete(), o.continue()) : t();
						};
					});
				}
				await Q(i.put(!0, "import:" + t));
				let s = "receipts:" + t, c = await Q(i.get(s));
				if (c) {
					for (let [e, t] of c) t <= n.erasedAt && c.delete(e);
					await Q(i.put(c, s));
				}
				let l = await Q(i.get("cutoff:" + t)) ?? 0;
				await Q(i.put(Math.max(l, n.erasedAt), "cutoff:" + t));
			}
			await this.insert(r, e, n.records);
			for (let e of n.records) {
				let n = await Q(r.index("auction").get([Z(t), e.id]));
				n && (n.submittedAt !== e.submittedAt || n.startPrice !== e.startPrice || n.subjectId !== e.subjectId) && await Q(r.put({
					...n,
					subjectId: e.subjectId,
					startPrice: e.startPrice,
					submittedAt: e.submittedAt
				}));
			}
			return await Q(i.put({
				...a,
				generation: n.generation,
				cursor: n.cursor,
				erasedAt: n.erasedAt
			}, e)), !!n.records.length || o && !!n.erasedAt;
		});
	}
}, Ut = "/v1/me/listing-history", Wt = "kosmore.listing-history", Gt = (e) => typeof e == "number" && Number.isSafeInteger(e) && e >= 0;
function Kt(e) {
	if (!e || !Gt(e.generation) || !Gt(e.cursor) || !Gt(e.erasedAt) || typeof e.hasMore != "boolean" || !Array.isArray(e.records) || !e.records.every(Ue)) throw Error("Services returned invalid listing history.");
	return e;
}
var qt = class {
	link;
	store = new Ht();
	work = Promise.resolve();
	queued = /* @__PURE__ */ new Map();
	retry = /* @__PURE__ */ new Map();
	constructor(e) {
		this.link = e;
	}
	install() {
		let e = async () => {
			chrome.alarms && !await chrome.alarms.get(Wt) && await chrome.alarms.create(Wt, { periodInMinutes: 5 });
		};
		e().catch(() => {}), chrome.runtime.onStartup?.addListener(() => {
			e().catch(() => {}), this.schedule();
		}), chrome.alarms?.onAlarm.addListener((e) => {
			e.name === Wt && chrome.tabs.query({ url: "https://kosmora.io/*" }).then((e) => {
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
			let t = Number(i.headers.get("Retry-After"));
			throw (i.status === 429 || i.status === 503 || i.status === 404) && this.retry.set(e.scope, Date.now() + Math.max(300, Number.isFinite(t) ? t : 0) * 1e3), Error("Listing history is unavailable (HTTP " + i.status + ").");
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
			let i = Kt(await (await this.checked(e, Ut + "/changes?" + r)).json());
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
			r.length && await this.checked(e, Ut + "/batch", "POST", {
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
			let i = await (await this.checked(n, Ut + "?generation=" + r.generation, "DELETE")).json();
			if (!Gt(i.generation) || i.generation <= r.generation || !Gt(i.erasedAt)) throw Error("Services could not confirm erasure.");
			await this.store.apply(n.scope, n.handle, {
				...i,
				records: [],
				hasMore: !1,
				cursor: 0
			}), await this.changed(n.handle);
		});
	}
}, Jt = class {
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
			for (let e of t) o.objectStore("listings").put(e);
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
}, Yt = 864e5, Xt = 100, Zt = "kosmore.deferredCard", Qt = "kosmore.pendingAccountLink", $t = 1;
function en(e) {
	return !e.interests || [...e.interests].some((e) => !e.aborted);
}
function tn() {
	let e = new Jt(), t = "", n, r = !0, i, a = new AbortController(), o = 0, s = /* @__PURE__ */ new Map(), c = /* @__PURE__ */ new Map(), l = !1, u, d, f, p = 0, m = /* @__PURE__ */ new Map(), h, g = 0, _ = /* @__PURE__ */ new Set(), v, y = fetch(chrome.runtime.getURL("services-config.json")).then(async (e) => {
		if (!e.ok) throw Error("Could not load the packaged Services URL.");
		let t = z(await e.json());
		if (typeof t.defaultBaseUrl != "string") throw Error("Missing defaultBaseUrl in services-config.json.");
		return {
			defaultBase: Se(t.defaultBaseUrl),
			legacyBase: typeof t.legacyBaseUrl == "string" ? Se(t.legacyBaseUrl) : void 0
		};
	}), b = Promise.all([e.connection(), y]).then(async ([a, o]) => {
		n = o.defaultBase;
		let s = a?.base || n;
		r = a?.usesDefault ?? (s === n || s === o.legacyBase), t = r ? n : s;
		let c = !!a && a.base !== t;
		i = c ? void 0 : a?.session, a && (c || a.usesDefault === void 0) && await e.saveConnection({
			base: t,
			usesDefault: r,
			session: i
		}, c), d = (await chrome.storage.session?.get(Qt))?.[Qt], d && d.target !== t && await A(), c && await ee();
		let l = (await chrome.storage?.session?.get(Zt))?.[Zt];
		l?.base === t && l?.player === i?.playerId && U(l?.id) && (v = l.id);
	}), x = Promise.resolve(), S = (e) => {
		let t = x.then(e);
		return x = t.catch(() => {}), t;
	}, C = fetch(chrome.runtime.getURL("card-cache-config.json")).then(async (e) => {
		let t = z(await e.json()), n = t.retentionDays, r = t.freshnessSeconds;
		if (typeof n != "number" || !Number.isInteger(n) || n < 1 || typeof r != "number" || !Number.isInteger(r) || r < 1 || r > n * 86400) throw Error("Invalid card cache configuration.");
		return {
			retention: n * Yt,
			freshness: r * 1e3
		};
	});
	C.catch(() => {}), b.catch(() => {});
	let w = new qt(async () => {
		await b;
		let e = i, n = t, r = a.signal;
		if (!(!e?.handle || e.blocked || e.expiresAt <= Date.now() || e.scopes && !e.scopes.includes("listings"))) return {
			scope: JSON.stringify([n, e.playerId]),
			handle: e.handle.toLowerCase(),
			signal: r,
			async request(t, a = "GET", o) {
				let s = await D(n, t, r, e.token, o, a);
				return s.status === 403 && (await s.clone().json().catch(() => ({})))?.error === "scope_missing" ? await S(async () => {
					!r.aborted && i === e && await E(n, {
						...e,
						scopes: (e.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				}) : await se(s, n, e, r), s;
			}
		};
	});
	w.install();
	let T = () => ({
		base: t,
		...i && {
			playerId: i.playerId,
			handle: i.handle ?? "Linked Kosmora account",
			expiresAt: i.expiresAt,
			blocked: i.blocked
		}
	});
	async function ee(e) {
		v = e, e ? await chrome.storage?.session?.set({ [Zt]: {
			id: e,
			base: t,
			player: i?.playerId
		} }).catch(() => {}) : await chrome.storage?.session?.remove(Zt).catch(() => {});
	}
	async function E(n, o, l = r) {
		await A(), a.abort(), a = new AbortController();
		for (let e of s.values()) e.resolve();
		s.clear();
		for (let e of c.values()) e.abort();
		c.clear(), _.clear(), h = void 0, g = 0, p = 0, m.clear(), t = n, r = l, i = o, await ee(), await e.saveConnection({
			base: t,
			usesDefault: r,
			session: i
		}), await chrome.storage.local.set({ [xe]: crypto.randomUUID() });
	}
	async function D(e, t, n, r, i, a = i === void 0 ? "GET" : "POST") {
		return fetch(e + t, {
			method: a,
			headers: {
				...r && { Authorization: `Bearer ${r}` },
				...i !== void 0 && { "Content-Type": "application/json" }
			},
			...i !== void 0 && { body: JSON.stringify(i) },
			credentials: "omit",
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([n, AbortSignal.timeout(15e3)])
		});
	}
	let O = (e) => btoa(String.fromCharCode(...e)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""), k = () => O(crypto.getRandomValues(/* @__PURE__ */ new Uint8Array(32)));
	async function A() {
		d && (await chrome.storage.session.remove(Qt), d = void 0, await chrome.declarativeNetRequest?.updateSessionRules({ removeRuleIds: [$t] }));
	}
	async function j(e) {
		await chrome.storage.session.set({ [Qt]: e }), d = e;
	}
	async function te(e, t, n) {
		let r = k(), i = k(), a = async (e) => O(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e)))), o = t ? await a(t) : void 0, s = d;
		if (s && s.target === e && s.expiresAt > Date.now() && (!t || s.inviteHash === o)) return s;
		await A();
		let c = Date.now() + 6e5, l = await D(e, "/v1/connect/start", n, void 0, {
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
	async function ne(e, r, i = !1) {
		let o = Se(e);
		if (i && !chrome.declarativeNetRequest?.updateSessionRules) throw Error("This browser cannot receive a sign-in link in another tab.");
		if (!await chrome.permissions.contains({ origins: [Ce(o)] })) throw Error("Allow access to the Services host before connecting.");
		u?.abort();
		let s = new AbortController();
		u = s;
		let c = await S(async () => {
			s.signal.throwIfAborted(), t !== o && await E(o, void 0, o === n);
			let e = AbortSignal.any([s.signal, a.signal]), c = await te(o, r?.trim(), e);
			if (e.throwIfAborted(), i) {
				let e = chrome.runtime.id + "\\.chromiumapp\\.org";
				await j(c), await chrome.declarativeNetRequest.updateSessionRules({
					removeRuleIds: [$t],
					addRules: [{
						id: $t,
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
			} else await A();
			return c;
		});
		if (i) return { url: c.authorizationUrl };
		let l = AbortSignal.any([s.signal, a.signal]);
		l.throwIfAborted();
		let d;
		try {
			d = await chrome.identity.launchWebAuthFlow({
				url: c.authorizationUrl,
				interactive: !0
			});
		} catch (e) {
			throw /couldn.t create a browser window/i.test(W(e)) ? (await S(async () => {
				l.throwIfAborted(), await j(c);
			}), Error("The browser could not open the sign-in window. Choose Copy Link to continue in another tab.")) : e;
		}
		if (!d) throw Error("Kosmora did not complete account linking.");
		return ie(c, d, l);
	}
	async function re(e) {
		let { link: n, signal: r } = await S(async () => {
			let n = d;
			if (!n || n.target !== t || n.expiresAt <= Date.now()) throw Error("This link has expired or has already been used. Return to KosMore Settings.");
			let r = new URLSearchParams(e).getAll("state");
			if (r.length !== 1 || r[0] !== n.state) throw Error("This callback does not match the link from KosMore Settings.");
			await A();
			let i = u ??= new AbortController();
			return {
				link: n,
				signal: AbortSignal.any([i.signal, a.signal])
			};
		});
		return ie(n, chrome.identity.getRedirectURL("kosmore-services") + "?" + e, r);
	}
	async function ie(e, t, n) {
		let { target: r, verifier: i, state: a } = e, o = chrome.identity.getRedirectURL("kosmore-services"), s = new URL(t), c = s.searchParams.get("code");
		if (s.origin + s.pathname !== o || s.hash || s.searchParams.getAll("state").length !== 1 || s.searchParams.get("state") !== a) throw Error("Kosmora returned an invalid account-linking callback.");
		let l = s.searchParams.get("error");
		if (l === "whitelist_required") throw Error("Approval required. Enter a tester invite or ask the administrator for access.");
		if (l === "invite_unavailable") throw Error("This invite is unavailable. Ask the administrator for a new code.");
		if (!c || s.searchParams.has("error") || s.searchParams.getAll("code").length !== 1) throw Error("Kosmora account linking was declined or failed.");
		let u = await D(r, "/v1/connect/exchange", n, void 0, {
			code: c,
			handoffVerifier: i
		});
		if (!u.ok) throw Error(`Services could not complete account linking (HTTP ${u.status}).`);
		let d = z(await u.json()), f = d.accessToken, p = Date.parse(String(d.expiresAtUtc));
		if (typeof f != "string" || !f || !Number.isFinite(p) || p <= Date.now()) throw Error("Services returned an invalid session.");
		let m = await D(r, "/v1/me", n, f);
		if (!m.ok) throw Error(`Services could not verify the linked account (HTTP ${m.status}).`);
		let h = z(await m.json());
		if (typeof h.id != "string" || !/^[a-f0-9]{24}$/.test(h.id)) throw Error("Services returned an invalid player identity.");
		n.throwIfAborted();
		let g = h.id;
		return S(async () => (n.throwIfAborted(), await E(r, {
			token: f,
			expiresAt: p,
			scopes: Array.isArray(d.scopes) ? d.scopes : void 0,
			playerId: g,
			handle: typeof h.handle == "string" ? h.handle : void 0
		}), w.schedule(), T()));
	}
	let M = (e, t) => JSON.stringify([e, t]), ae = (e, t, n) => JSON.stringify([
		e,
		t,
		n
	]);
	async function N(n, r) {
		let o = i, s = t, c = a.signal, { retention: l, freshness: u } = await C, d = await e.get("cards", M(s, n)), f = (r && o && !o.blocked && o.handle?.toLowerCase() === r && o.expiresAt > Date.now() ? await Promise.all(["all", n].map((t) => e.get("listings", ae(s, o.playerId, t)))) : []).filter((e) => !!e && (e.freshUntil ?? 0) > Date.now()).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0];
		c.throwIfAborted();
		let p = Date.now(), m = d ? Math.min(d.fetchedAt + u, d.freshUntil) : 0, h = f?.listings.filter((e) => e.subjectId === n && Date.parse(e.endsAt) > p);
		return !d || d.fetchedAt <= p - l || d.missing && m <= p ? {
			stale: !0,
			until: 0,
			listings: h,
			listingsAsOf: f?.startedAt ?? f?.fetchedAt,
			listingsUntil: f?.freshUntil,
			accessBlocked: o?.blocked
		} : {
			accessBlocked: o?.blocked,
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
	function P(e, t) {
		let n = e && /^\d+$/.test(e) ? Number(e) * 1e3 : e ? Date.parse(e) - Date.now() : typeof t == "number" && Number.isFinite(t) ? t * 1e3 : 15e3;
		return Math.max(1e3, Number.isFinite(n) ? n : 15e3);
	}
	async function oe(e, t) {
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
	async function se(e, t, n, r) {
		return e.status !== 401 && e.status !== 403 ? !1 : (await S(async () => {
			!r.aborted && i === n && await E(t, e.status === 403 ? {
				...n,
				blocked: !0
			} : void 0);
		}), !0);
	}
	async function F(n) {
		let r = i, o = t, s = a.signal;
		if (!r || !n || r.handle?.toLowerCase() !== n || r.blocked || r.expiresAt <= Date.now() || r.scopes && !r.scopes.includes("listings")) return;
		let c = ae(o, r.playerId, "all"), l = await e.get("listings", c);
		if (s.throwIfAborted(), (l?.freshUntil ?? 0) > Date.now() || Math.max(g, p) > Date.now()) return;
		if (h) return h;
		let u = (async () => {
			let t = Date.now(), n = await D(o, "/v1/me/listings", s, r.token);
			if (n.status === 403 && (await n.clone().json().catch(() => ({})))?.error === "scope_missing") {
				await S(async () => {
					!s.aborted && i === r && await E(o, {
						...r,
						scopes: (r.scopes ?? ["identity"]).filter((e) => e !== "listings")
					});
				});
				return;
			}
			if (await se(n, o, r, s)) return;
			if (!n.ok) {
				g = Date.now() + P(n.headers.get("Retry-After")), n.status === 429 && (p = g);
				return;
			}
			let a = z(await n.json()).auctions;
			if (!Array.isArray(a)) throw Error("Invalid listing snapshot.");
			let u = a.flatMap((e) => {
				let t = z(z(e).card).id;
				if (!U(t)) throw Error("Invalid listing card.");
				return Ee([e], t).map((e) => ({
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
			let m = new Set([...l?.listings ?? [], ...u].flatMap((e) => e.subjectId ? [e.subjectId] : []));
			m.size && oe([...m], {}).catch(() => {});
		})().catch((e) => {
			throw s.aborted || (g = Date.now() + 15e3), e;
		}).finally(() => {
			h === u && (h = void 0);
		});
		return h = u, u;
	}
	async function ce(t, n, r, i, a) {
		let o = Date.now(), s = await D(n, "/v1/cards/details", i, r.token, {
			ids: t,
			includeMyListings: a,
			...a && { preferScopedBatch: !0 }
		});
		if (await se(s, n, r, i)) return;
		if (!s.ok) {
			p = Date.now() + P(s.headers.get("Retry-After"));
			return;
		}
		let c = z(await s.json());
		if (a && c.myListingsStatus === "scope-missing" && (g = r.expiresAt), !Array.isArray(c.cards)) throw Error("Invalid Services batch.");
		i.throwIfAborted();
		let l = new Set(t), u = [], d = {}, f = [], h = [], _ = /* @__PURE__ */ new Set(), v = Date.now(), y = v + P(s.headers.get("Retry-After"), c.retryAfterSeconds), b = await e.getCards(t.map((e) => M(n, e))), x = new Map(t.map((e, t) => [e, b[t]]));
		for (let e of c.cards) try {
			let t = z(e), i = t.id;
			if (!U(i) || !l.delete(i)) continue;
			if (a && c.myListingsStatus === "fresh" && Array.isArray(t.myListings)) {
				let e = Date.parse(String(c.myListingsFreshUntilUtc));
				_.add(i), h.push({
					key: ae(n, r.playerId, i),
					startedAt: o,
					fetchedAt: v,
					freshUntil: Number.isFinite(e) ? e : v + 6e4,
					listings: Ee(t.myListings, i).map((e) => ({
						...e,
						subjectId: i
					}))
				});
			}
			if (a && c.myListingsStatus === "unavailable" && (g = Math.max(g, y)), t.status !== "fresh" && t.status !== "stale" && t.status !== "notFound") {
				m.set(i, y);
				continue;
			}
			let s = Date.parse(String(t.fetchedAtUtc)), p = Date.parse(String(t.freshUntilUtc));
			if (!Number.isFinite(s) || !Number.isFinite(p) || p < s) throw Error("Invalid Services cache timestamps.");
			t.status === "stale" && m.set(i, y);
			let b = M(n, i), S = x.get(i);
			if (S && (S.fetchedAt > s || S.fetchedAt === s && S.freshUntil >= p)) continue;
			let C = t.status === "notFound" ? {
				key: b,
				fetchedAt: s,
				freshUntil: p,
				missing: !0
			} : {
				key: b,
				fetchedAt: s,
				freshUntil: t.status === "stale" ? Math.min(p, v) : p,
				card: Te(t.details, i)
			};
			f.push(C), u.push(i), S || (d[i] = s);
		} catch {
			U(e?.id) && m.set(e.id, y);
		}
		for (let e of l) m.set(e, y);
		i.throwIfAborted(), await e.save(f, h, i), i.throwIfAborted();
		let S = [.../* @__PURE__ */ new Set([...u, ..._])];
		S.length && oe(S, d).catch(() => {});
	}
	async function le() {
		l = !0;
		try {
			for (; s.size;) {
				for (let [e, t] of s) en(t) || (s.delete(e), t.resolve());
				if (!s.size) break;
				let e = [...s], n = e.filter(([, e]) => !e.background), r = (n[0] ?? e[0])[1].privateDemand, o = n.filter(([, e]) => e.privateDemand === r).slice(0, Xt), c = o.length ? o.some(([, e]) => e.scoped) : e[0][1].scoped;
				for (let t of e) {
					if (o.length === Xt) break;
					t[1].background && t[1].scoped === c && t[1].privateDemand === r && o.push(t);
				}
				let l = i, u = a.signal, d = t;
				try {
					v && _.add(v);
					for (let e of _) {
						if (r || c || o.length === Xt) break;
						_.delete(e), s.has(e) || (m.get(e) ?? 0) > Date.now() || (L(e, r), o.push([e, s.get(e)]));
					}
					if (v && o.some(([e]) => e === v) && await ee(), u.throwIfAborted(), l && !l.blocked && l.expiresAt > Date.now() && p <= Date.now()) {
						let e = await ue(o.map(([e]) => e), d);
						u.throwIfAborted();
						let t = e.filter((e) => en(s.get(e)));
						t.length && await ce(t, d, l, u, r);
					}
				} catch {
					u.aborted || (p = Date.now() + 15e3);
				} finally {
					for (let [e, t] of o) s.get(e) === t && s.delete(e), t.resolve();
				}
			}
		} finally {
			l = !1;
		}
	}
	function I(e, t, n = {}) {
		if (!(!i || i.blocked || i.expiresAt <= Date.now() || p > Date.now() || (m.get(e) ?? 0) > Date.now())) return _.delete(e), L(e, t, n);
	}
	function L(e, t, { background: n = !1, scoped: r = !1, interest: i } = {}) {
		let a = s.get(e);
		if (a) return a.privateDemand ||= t, a.background &&= n, a.scoped ||= r, i ? a.interests?.add(i) : a.interests = void 0, a.promise;
		let o, c = new Promise((e) => {
			o = e;
		});
		return s.set(e, {
			promise: c,
			resolve: o,
			privateDemand: t,
			background: n,
			scoped: r,
			interests: i && /* @__PURE__ */ new Set([i])
		}), !l && f === void 0 && (f = setTimeout(() => {
			f = void 0, le().catch(() => {});
		}, 35)), c;
	}
	async function ue(t, n) {
		let { freshness: r } = await C, i = await e.getCards(t.map((e) => M(n, e))), a = Date.now();
		return t.filter((e, t) => {
			let n = i[t];
			return !n || Math.min(n.freshUntil, n.fetchedAt + r) <= a;
		});
	}
	async function R(n, r, c, l = !1, u = !1, d = !1, f = !1, h = !1) {
		if (i && i.expiresAt <= Date.now() && await S(async () => {
			i && i.expiresAt <= Date.now() && await E(t);
		}), !t) return {};
		let y = a.signal;
		if (c || d) {
			if (!i || i.blocked || d && p > Date.now()) return {};
			let e = await ue([...new Set(n)], t);
			if (y.throwIfAborted(), d) return await Promise.all(e.map((e) => I(e, !1, { background: !0 }))), {};
			for (let t of e) s.has(t) || (_.add(t), _.size > 500 && _.delete(_.values().next().value));
			return !v && _.size && await ee(_.values().next().value), {};
		}
		let { retention: b } = await C, x = Date.now();
		if (x - o >= 36e5) {
			o = x;
			for (let [e, t] of m) t <= x && m.delete(e);
			e.prune(x - b).catch(() => {});
		}
		let w = {}, T = [...new Set(n)], D = u && r !== void 0 && i?.handle?.toLowerCase() === r && !i.blocked && (!i.scopes || i.scopes.includes("listings"));
		if (h) {
			let e = await Promise.all(T.map((e) => N(e, r)));
			y.throwIfAborted();
			let t = T.filter((t, n) => (w[t] = e[n], e[n].stale)), n = !!D && g <= Date.now() && t.some((e) => w[e].listings === void 0);
			await Promise.all(t.map((e) => I(e, n, { scoped: !0 }))), y.throwIfAborted(), await Promise.all(t.map(async (e) => {
				w[e] = await N(e, r);
			}));
		}
		return await Promise.all(T.map(async (e) => {
			let t = w[e] ?? await N(e, r);
			y.throwIfAborted();
			let n = D && t.listings === void 0;
			if (t.stale && !l && !h) {
				let i = I(e, n && g <= Date.now(), { scoped: f });
				(n || !t.card) && (await i, y.throwIfAborted(), t = await N(e, r));
			}
			if (n && !t.missing && t.listings === void 0) {
				try {
					await F(r);
				} catch (e) {
					if (!t.card || y.aborted) throw e;
				}
				y.throwIfAborted(), t = await N(e, r);
			}
			w[e] = t;
		})), y.throwIfAborted(), w;
	}
	return chrome.runtime.onMessage.addListener((o, s, l) => {
		if (s.id !== chrome.runtime.id || !o || typeof o.requestId != "string") return !1;
		let d = s.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), f = s.frameId === 0 && s.tab && s.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("link-complete.html"), p = s.tab && s.frameId === 0 && s.url?.startsWith("https://kosmora.io/");
		return !(d && [
			"servicesStatus",
			"servicesRetry",
			"servicesSave",
			"servicesConnect",
			"servicesCopyLink",
			"servicesDisconnect",
			"servicesEraseHistory"
		].includes(o.op)) && !(f && o.op === "servicesFinishLink") && !(p && [
			"servicesRead",
			"servicesObserve",
			"servicesPrefetch",
			"servicesPeek",
			"servicesCollectionVisible",
			"servicesCollectionAhead"
		].includes(o.op)) ? !1 : (b.then(async () => {
			switch (o.op) {
				case "servicesStatus": return i && i.expiresAt <= Date.now() && await S(async () => {
					i && i.expiresAt <= Date.now() && await E(t);
				}), T();
				case "servicesRetry": return S(async () => {
					let e = i;
					if (!e?.blocked) return T();
					let n = await D(t, "/v1/me", a.signal, e.token);
					if (n.status === 401) await E(t);
					else if (n.ok) await E(t, {
						...e,
						blocked: !1
					});
					else if (n.status !== 403) throw Error("Services is temporarily unavailable.");
					return T();
				});
				case "servicesSave": {
					if (typeof o.base != "string") throw Error("Invalid Services URL.");
					let a = o.base ? Se(o.base) : n;
					return a !== t && u?.abort(), S(async () => {
						let o = a === n;
						return a === t ? r !== o && (await e.saveConnection({
							base: t,
							session: i,
							usesDefault: o
						}, !1), r = o) : await E(a, void 0, o), T();
					});
				}
				case "servicesFinishLink":
					if (typeof o.query != "string" || o.query.length > 1024) throw Error("Invalid account-linking callback.");
					return re(o.query);
				case "servicesConnect":
				case "servicesCopyLink":
					if (typeof o.base != "string") throw Error("Invalid Services URL.");
					return ne(o.base, typeof o.inviteCode == "string" ? o.inviteCode : void 0, o.op === "servicesCopyLink");
				case "servicesEraseHistory":
					if (typeof o.playerId != "string" || typeof o.base != "string") throw Error("Confirm the linked account.");
					return await w.erase(o.playerId, o.base), T();
				case "servicesDisconnect": return u?.abort(), S(async () => {
					let e = i, n = t;
					if (await E(n), e && e.expiresAt > Date.now()) {
						let t = await D(n, "/v1/disconnect", a.signal, e.token, {});
						if (!t.ok && t.status !== 401) throw Error("Disconnected locally. Services could not revoke the previous session.");
					}
					return T();
				});
				case "servicesCollectionAhead": {
					if (!Array.isArray(o.ids) || o.ids.length > Xt || !o.ids.every(U)) throw Error("Invalid collection card request.");
					let e = new Set(o.ids), t = s.documentId ?? String(s.tab?.id);
					if (c.get(t)?.abort(), c.delete(t), !e.size) return [];
					let n = new AbortController();
					c.set(t, n);
					try {
						await Promise.all([...e].map((e) => I(e, !1, {
							scoped: !0,
							background: !0,
							interest: n.signal
						})));
					} finally {
						c.get(t) === n && c.delete(t);
					}
					return [];
				}
				case "servicesCollectionVisible": {
					if (!Array.isArray(o.ids) || o.ids.length > Xt || !o.ids.every(U)) throw Error("Invalid collection card request.");
					let e = [...new Set(o.ids)], n = a.signal, r = new Set(await ue(e, t));
					n.throwIfAborted();
					for (let e of r) I(e, !1, { scoped: !0 });
					return e.filter((e) => !r.has(e));
				}
				default:
					if (!Array.isArray(o.ids) || o.ids.length > 500 || !o.ids.every(U)) throw Error("Invalid card request.");
					return R(o.ids, typeof o.account == "string" && /^[a-z0-9_]{1,24}$/.test(o.account) ? o.account : void 0, o.op === "servicesObserve", o.op === "servicesPeek", o.op === "servicesRead" && o.includeMyListings === !0, o.op === "servicesPrefetch", o.collection === !0, o.op === "servicesRead" && o.waitForRefresh === !0);
			}
		}).then((e) => l({
			requestId: o.requestId,
			ok: !0,
			data: e
		}), (e) => l({
			requestId: o.requestId,
			ok: !1,
			error: W(e)
		})), !0);
	}), w;
}
// src/shared/pricing-card.ts
var nn = [
	"Serial",
	"State",
	"IsInTrade",
	"IsAlbumLocked",
	"IsExclusive",
	"AcquiredAt"
], rn = [
	...nn,
	"OwnedCopyCount",
	"Interest",
	"HasInterest",
	"Readership"
], an = [
	"LowestListed",
	"ActiveListingCount",
	"HasActiveListings",
	"LowestListingBids"
];
function on(e, t) {
	let n = 0, r;
	for (let i of e) if (!/cancel/i.test(i.state ?? "")) {
		if (i.group !== "unsold") break;
		if (r ??= i.startPrice, ++n >= t) return r;
	}
}
// src/shared/observed-copies.ts
function sn(e, t) {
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
function cn(e, t, n, r, i = [], a = []) {
	let o = e?.base ?? {
		at: t,
		ids: e?.ids,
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
// src/pricing-collection.ts
var ln;
function $() {
	return ln ??= new Promise((e, t) => {
		let n = indexedDB.open("kosmore.pricing-collection", 4);
		n.onupgradeneeded = () => {
			n.result.objectStoreNames.contains("observed") || n.result.createObjectStore("observed", { keyPath: [
				"account",
				"subject",
				"key"
			] }).createIndex("account", "account");
			for (let e of [
				"marketSales",
				"markets",
				"openings",
				"albums",
				"fusionReceipts"
			]) n.result.objectStoreNames.contains(e) || n.result.createObjectStore(e);
		}, n.onsuccess = () => e(n.result), n.onerror = () => t(n.error);
	}).catch((e) => {
		throw ln = void 0, e;
	});
}
function un(e) {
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
function dn(e, t, n) {
	let r = e.get([
		t.account,
		t.subject,
		t.key
	]);
	r.onsuccess = () => {
		let i = r.result;
		if (t.ownership) {
			if ((t.source === "collection grid" || t.source === "collection badge") && i?.ownership && t.ownership.minimum <= i.ownership.minimum && (i.ownership.ids || i.ownershipFinish && i.ownershipFinish !== t.ownershipFinish) || (i?.ownership?.base?.at ?? i?.at ?? -1) > t.at) return;
			let n = cn(i?.ownership, i?.at ?? -1, t.at, t.ownership);
			e.put({
				...i && i.at > t.at ? i : t,
				ownership: n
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
async function fn(e, t, n, r, i = !1) {
	let a = [];
	if (n) {
		let n = ve(r);
		for (let e of n.copies) e.numberOne === void 0 && e.serial !== void 0 && (e.numberOne = e.serial === 1);
		a.push({
			account: e,
			at: t,
			subject: n.subjectId,
			key: "details",
			source: "collection detail",
			native: n
		}), a.push({
			account: e,
			at: t,
			subject: n.subjectId,
			key: "ownership",
			source: "collection detail",
			ownership: {
				minimum: n.copies.length,
				ids: n.copies.map((e) => e.id.toLowerCase())
			}
		});
	} else {
		let n = /* @__PURE__ */ new Map();
		for (let { target: o, quantity: s } of un(r)) {
			let r = n.get(o.subjectId) ?? {
				quantity: 0,
				copies: /* @__PURE__ */ new Set(),
				finishes: /* @__PURE__ */ new Map()
			};
			if (r.quantity = Math.max(r.quantity, s), o.variant) {
				let e = G(o.variant);
				r.finishes.set(e, Math.max(r.finishes.get(e) ?? 0, s));
			}
			o.copyId && r.copies.add(o.copyId), n.set(o.subjectId, r), a.push({
				account: e,
				at: t,
				subject: o.subjectId,
				source: i ? "collection badge" : "collection grid",
				key: o.copyId ?? "group:" + (o.variant ? G(o.variant) : "unknown"),
				target: o
			});
		}
		for (let [r, { quantity: o, copies: s, finishes: c }] of n) a.push({
			account: e,
			at: t,
			subject: r,
			key: "ownership",
			ownershipFinish: c.size === 1 ? [...c.keys()][0] : void 0,
			source: i ? "collection badge" : "collection grid",
			ownership: { minimum: Math.max(o, s.size, [...c.values()].reduce((e, t) => e + t, 0)) }
		});
	}
	if (!a.length) return [];
	let o = /* @__PURE__ */ new Set(), s = await $();
	return await new Promise((e, t) => {
		let n = s.transaction("observed", "readwrite"), r = n.objectStore("observed");
		for (let e of a) dn(r, e, o);
		n.oncomplete = () => e(), n.onabort = () => t(n.error);
	}), [...o];
}
async function pn(e, t, n) {
	let r = t.sales, i = await $();
	await new Promise((a, o) => {
		let s = i.transaction(["marketSales", "markets"], "readwrite"), c = s.objectStore("markets"), l = [e, t.finish], u = c.get(l);
		u.onsuccess = () => {
			(!u.result || u.result.at < n) && c.put({
				at: n,
				history: t
			}, l);
		};
		let d = s.objectStore("marketSales"), f = d.get(e);
		f.onsuccess = () => {
			let t = f.result ?? [];
			for (let e of r) {
				let n = t.findIndex((t) => t.finish === e.finish && !!t.numberOne == !!e.numberOne);
				n < 0 ? t.push(e) : Date.parse(t[n].soldAt) < Date.parse(e.soldAt) && (t[n] = e);
			}
			d.put(t, e);
		}, s.oncomplete = () => a(), s.onabort = () => o(s.error);
	});
}
async function mn(e) {
	let t = await $();
	return new Promise((n, r) => {
		let i = t.transaction("marketSales").objectStore("marketSales").get(e);
		i.onsuccess = () => n(i.result ?? []), i.onerror = () => r(i.error);
	});
}
async function hn(e, t) {
	let n = await $();
	return new Promise((r, i) => {
		let a = n.transaction(e).objectStore(e).get(t);
		a.onsuccess = () => r(a.result), a.onerror = () => i(a.error);
	});
}
function gn(e, t) {
	return hn("markets", [e, t]);
}
function _n(e, t, n) {
	return hn("observed", [
		e,
		t,
		n
	]);
}
function vn(e, t) {
	return hn("openings", [e, t.toLowerCase()]);
}
async function yn(e, t, n) {
	let r = be(t);
	if (!r.length) return [];
	let i = [e, r[0].openingId.toLowerCase()], a = await $();
	return new Promise((t, o) => {
		let s = a.transaction(["openings", "observed"], "readwrite"), c = s.objectStore("openings"), l = c.get(i), u = /* @__PURE__ */ new Set();
		l.onsuccess = () => {
			if (!(l.result && l.result.at >= n)) {
				for (let e of l.result?.cards ?? []) u.add(e.subjectId);
				c.put({
					at: n,
					cards: r
				}, i);
				for (let t of r) {
					u.add(t.subjectId);
					let r = t.instanceId.toLowerCase();
					dn(s.objectStore("observed"), {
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
					}, u);
				}
			}
		}, s.oncomplete = () => t([...u]), s.onabort = () => o(s.error);
	});
}
function bn(e, t) {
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
function xn(e, t) {
	return hn("albums", [e, t]);
}
function Sn(e, t) {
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
async function Cn(e, t, n, r) {
	let i = z(r);
	if (i.owner !== void 0 && String(i.owner).toLowerCase() !== e || !Array.isArray(i.items) || typeof i.cursor != "string" || i.next !== null && typeof i.next != "string") return [];
	let a = i.cursor, o = {
		at: n,
		next: i.next,
		items: i.items.flatMap((e, t) => {
			let n = bn(e, !0);
			return n ? [{
				target: n,
				slot: t
			}] : [];
		})
	}, s = await $(), c = /* @__PURE__ */ new Set();
	return new Promise((r, i) => {
		let l = s.transaction(["albums", "observed"], "readwrite"), u = l.objectStore("albums"), d = [e, t], f = u.get(d);
		f.onsuccess = () => {
			let t = f.result ?? {};
			if (!((t["p:" + a]?.at ?? -1) >= n || (t["p:"]?.at ?? -1) > n)) {
				for (let [e, r] of Object.entries(t)) (e === "p:" + a || !a && r.at <= n) && (r.items.forEach(({ target: e }) => c.add(e.subjectId)), delete t[e]);
				t["p:" + a] = o, u.put(t, d);
				for (let { target: t } of o.items) c.add(t.subjectId), t.copyId && dn(l.objectStore("observed"), {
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
async function wn(e, t, n) {
	let r = z(n);
	if (!Array.isArray(r.cards) || !Array.isArray(r.consumed)) return [];
	let i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set(), o = r.inputsComplete !== !0;
	for (let [e, t] of [[r.cards, !0], [r.consumed, !1]]) for (let n of e) {
		let e = bn(n, !1);
		if (!e) {
			let e = !t && q(typeof n == "string" ? n : n?.instanceId ?? n?.copyId ?? n?.copy);
			e ? a.add(e) : t || (o = !0);
			continue;
		}
		let r = i.get(e.subjectId) ?? {
			gained: [],
			lost: []
		};
		(t ? r.gained : r.lost).push(e), i.set(e.subjectId, r);
	}
	if (a.size) {
		let t = await $();
		await new Promise((n, r) => {
			let o = t.transaction("observed"), s = o.objectStore("observed").index("account").openCursor(e);
			s.onsuccess = () => {
				if (!s.result) return;
				let e = s.result.value, t = e.native?.copies.map((e) => e.id.toLowerCase()) ?? [e.key];
				for (let n of t) if (a.delete(n)) {
					let t = i.get(e.subject) ?? {
						gained: [],
						lost: []
					};
					t.lost.push({
						subjectId: e.subject,
						copyId: n,
						name: "Card " + e.subject
					}), i.set(e.subject, t);
				}
				a.size && s.result.continue();
			}, o.oncomplete = () => n(), o.onabort = () => r(o.error);
		});
	}
	if (!i.size) return [];
	let s = await $(), c = /* @__PURE__ */ new Set(), l = [...i.values()], u = (e) => e.flatMap((e) => e.copyId ? [e.copyId] : []).sort()[0], d = u(l.flatMap((e) => e.gained)), f = d ?? u(l.flatMap((e) => e.lost));
	return new Promise((n, r) => {
		let l = s.transaction(["observed", "fusionReceipts"], "readwrite"), u = l.objectStore("observed");
		function p() {
			for (let [n, { gained: r, lost: s }] of i) {
				let i = [
					e,
					n,
					"ownership"
				], l = u.get(i), d = u.get([
					e,
					n,
					"details"
				]);
				d.onsuccess = () => {
					let i = l.result, f = d.result;
					if (!i && !f && !r.length && !s.some((e) => e.copyId)) return;
					let p = i?.at ?? f?.at ?? -1, m = f?.native?.copiesKnown === !1 ? void 0 : f?.native?.copies.map((e) => e.id.toLowerCase()), h = i?.ownership ?? (m && {
						ids: m,
						minimum: m.length
					}), g = o || a.size > 0 || [...r, ...s].some((e) => !e.copyId), _ = [], v = [];
					for (let r of s) r.copyId && (v.push(r.copyId), dn(u, {
						account: e,
						subject: n,
						key: r.copyId,
						at: t,
						source: "fusion",
						removed: !0
					}, c));
					for (let i of r) i.copyId && (_.push(i.copyId), dn(u, {
						account: e,
						subject: n,
						key: i.copyId,
						at: t,
						source: "fusion",
						target: i
					}, c));
					if (t < (i?.ownership?.base?.at ?? p)) return;
					let y = cn(h, p, t, g ? { minimum: +!!r.length } : void 0, _, v);
					u.put({
						account: e,
						subject: n,
						key: "ownership",
						at: Math.max(p, t),
						source: "fusion",
						ownership: y
					}), c.add(n);
				};
			}
		}
		if (f) {
			let n = l.objectStore("fusionReceipts"), r = [
				e,
				f,
				d ? "gained" : "lost"
			], i = n.get(r);
			i.onsuccess = () => {
				i.result === void 0 && (n.put(t, r), p());
			};
		} else p();
		l.oncomplete = () => n([...c]), l.onabort = () => r(l.error);
	});
}
var Tn = /* @__PURE__ */ new Map(), En;
function Dn(e, t) {
	if (!t.length) return;
	let n = Tn.get(e) ?? /* @__PURE__ */ new Set();
	t.forEach((e) => n.add(e)), Tn.set(e, n), En ??= setTimeout(() => {
		En = void 0;
		let e = [...Tn];
		Tn.clear(), chrome.tabs.query({ url: "https://kosmora.io/*" }).then((t) => Promise.allSettled(t.flatMap((t) => t.id === void 0 ? [] : e.map(([e, n]) => chrome.tabs.sendMessage(t.id, {
			op: "policyObservationsChanged",
			account: e,
			ids: [...n]
		}, { frameId: 0 }))))).catch(() => {});
	}, 25);
}
async function On(e, t) {
	let [n, r, i, a] = await Promise.all([
		_n(e, t.subjectId, "details"),
		_n(e, t.subjectId, "ownership"),
		t.albumId ? xn(e, t.albumId) : void 0,
		Promise.all((t.openingIds ?? []).map((t) => vn(e, t)))
	]), o = sn(t, a), s = t.copyId ?? Sn(i, t)?.copyId ?? o?.card.instanceId, c = r?.ownership, l = n?.at ?? -1, u = c?.ids && r.at >= l ? new Set(c.ids) : void 0, d = /* @__PURE__ */ new Map();
	for (let e of n?.native?.copies ?? []) {
		let t = e.id.toLowerCase();
		(!u || u.has(t)) && d.set(t, e);
	}
	let f = new Set(u ? [...u].filter((e) => !d.has(e)) : []);
	for (let [e, t] of Object.entries(c?.changes ?? {})) t.at < l || (t.owned ? f.add(e) : d.delete(e));
	s && f.add(s.toLowerCase());
	let p = Math.max(l, r?.at ?? -1);
	await Promise.all([...f].map(async (n) => {
		let i = await _n(e, t.subjectId, n);
		if (!i || i.at < l) return;
		if (p = Math.max(p, i.at), i.removed) {
			d.delete(n);
			return;
		}
		if (u && !u.has(n) && r.at >= i.at) return;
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
	let m = u ? [...u].every((e) => d.has(e)) && d.size === u.size : !!n?.native && n.native.copiesKnown !== !1 && (!r || r.at <= l);
	return {
		copies: [...d.values()],
		at: p,
		complete: m,
		id: s,
		openingKnown: a.length > 0 && a.every(Boolean)
	};
}
function kn() {
	chrome.runtime.onMessage.addListener((e, t, n) => t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") ? !1 : e?.op === "tooltipObservation" && /^[a-z0-9_]{1,24}$/.test(e.account) && U(e.target?.subjectId) ? (On(e.account, e.target).then(n, () => n(null)), !0) : e?.op === "cachedMarketSales" && U(e.id) ? (mn(e.id).then(n, () => n([])), !0) : e?.op === "marketSalesObserved" && U(e.id) && We(e.finish) && Number.isSafeInteger(e.at) && e.at <= Date.now() ? (Promise.resolve().then(() => pn(e.id, ye(e.raw, e.finish), e.at)).then(() => {
		Dn("", [e.id]), n(!0);
	}, () => n(!1)), !0) : e?.op !== "cardResponseObserved" && e?.op !== "pricingCollectionObserved" && e?.op !== "pricingOpeningObserved" || !/^[a-z0-9_]{1,24}$/.test(e.account) || !Number.isSafeInteger(e.at) || e.at > Date.now() ? !1 : ((e.op === "cardResponseObserved" ? e.source === "album" && q(e.album) ? Cn(e.account, e.album.toLowerCase(), e.at, e.raw) : e.source === "fusion" ? wn(e.account, e.at, e.raw) : Promise.resolve([]) : e.op === "pricingOpeningObserved" ? yn(e.account, e.raw, e.at) : fn(e.account, e.at, e.detail, e.raw, e.displayed === !0)).then((t) => {
		Dn(e.account, t), n(!0);
	}, () => n(!1)), !0));
}
// src/shared/policy-inputs.ts
function An(e, t, n) {
	let r = (...e) => e.some((e) => t.has("Card." + e)), i = !e.rarity && (n || r("Rarity", "DiscountPrice") || [...t].some((e) => /^Card\.Is(Common|Uncommon|Rare|Epic|Legendary|Mythic)$/.test(e))), a = r("DiscountPrice", "IsEligibleForDiscount"), o = r(...nn, "CopyId") || a || e.numberOne === void 0 && (n || r("IsNumberOne", "LastSale", "LastSaleDate")), s = r("LastSale", "LastSaleDate", "Median", "HighSale", "LowSale", "SaleCount");
	return {
		market: i || s || r("Families", "HasFamilies", "FamilyIds", "QuestIds", "IsQuest", ...an),
		sales: s,
		discount: a,
		copy: o,
		native: o || i || !e.variant || r(...rn, "Families", "HasFamilies", "FamilyIds", "IsQuest"),
		listings: a || r("LowestListed", "LowestListingBids"),
		latest: r("MyLastListing", "HasMyLastListing")
	};
}
var jn = {
	defaultBaseUrl: "https://kosmore-api.syksystem.com",
	legacyBaseUrl: "https://kosmore-api.syksystem.com"
}, Mn = {
	retentionDays: 30,
	freshnessSeconds: 300
}, Nn = new Jt(), Pn = new Ht();
async function Fn(e, t, n, r, i) {
	let a = await Nn.connection(), o = a?.base ?? jn.defaultBaseUrl, s = a?.session, c = s && !s.blocked && s.handle?.toLowerCase() === n && s.expiresAt > Date.now() ? s.playerId : void 0, l = c && JSON.stringify([o, c]), u = new Rt(chrome.storage.local, chrome.storage.session), d = e.map((e) => An(e, t, i)), f = [...new Set(e.flatMap((e, t) => d[t].market ? [e.subjectId] : []))], p = o && f.length ? await Nn.getCards(f.map((e) => JSON.stringify([o, e]))) : [], m = new Map(f.map((e, t) => [e, p[t]])), h = n ? [...new Set(e.flatMap((e, t) => d[t].copy && !e.copyId ? e.openingIds ?? [] : []))] : [], g = new Map(await Promise.all(h.map(async (e) => [e, await vn(n, e)]))), _ = c && d.some((e) => e.listings) ? await Nn.get("listings", JSON.stringify([
		o,
		c,
		"all"
	])) : void 0, v = n && d.some((e) => e.listings) ? Ge(n) : void 0, y = v ? (await chrome.storage.local.get(v))[v] : void 0, b = /* @__PURE__ */ new Map(), x = /* @__PURE__ */ new Map();
	function S(e, t) {
		let r = e + ":" + t, i = b.get(r) ?? _n(n, e, t);
		return b.set(r, i), i;
	}
	let C = await Promise.all(e.map(async (e, i) => {
		let a = e.subjectId, s = d[i], f = m.get(a), p = !e.copyId && s.copy && e.openingIds ? sn(e, e.openingIds.map((e) => g.get(e))) : void 0, h;
		if (n && s.copy && !e.copyId && e.albumId) {
			let t = x.get(e.albumId) ?? xn(n, e.albumId);
			x.set(e.albumId, t), h = Sn(await t, e);
		}
		let v = e.copyId ?? p?.card.instanceId ?? h?.copyId, [b, C, w, T, ee, E, D] = await Promise.all([
			n && s.native ? S(a, "details") : void 0,
			n && s.native && (v || !e.rarity && e.variant) ? S(a, v?.toLowerCase() ?? "group:" + G(e.variant)) : void 0,
			n && s.latest ? Pn.latest(n, l, a) : void 0,
			n && s.discount && v ? u.tracked(n, a) : void 0,
			t.has("Card.LastSale") || t.has("Card.LastSaleDate") ? mn(a) : void 0,
			s.listings && c ? Nn.get("listings", JSON.stringify([
				o,
				c,
				a
			])) : void 0,
			n && (s.copy || t.has("Card.OwnedCopyCount")) ? S(a, "ownership") : void 0
		]), O = (E?.startedAt ?? E?.fetchedAt ?? -1) >= (_?.startedAt ?? _?.fetchedAt ?? -1) ? E : _, k = Date.now(), A = O?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > k), j = b?.native;
		if (j && D?.source === "fusion" && D.at > b.at) {
			let e = D.ownership?.ids;
			j = {
				...j,
				copiesKnown: !1,
				copies: j.copies.filter((t) => e ? e.includes(t.id.toLowerCase()) : !(C?.removed && t.id.toLowerCase() === v?.toLowerCase()))
			};
		}
		let te = y?.copies[a], ne = j && j.copiesKnown !== !1 && (!te || b.at >= te.at) ? {
			at: b.at,
			auctionIds: j.copies.flatMap((e) => e.auctionId ? [e.auctionId] : [])
		} : te, re = ne && Ye(ne), ie = O?.startedAt ?? O?.fetchedAt ?? 0, M = re && re.at > ie ? re : A && {
			at: ie,
			count: A.length
		}, ae = s.discount && (Xe(y?.changes ?? {}, a, M, k, re) ?? (M && M.count > 0)), N = {}, P = j?.copies.find((e) => e.id.toLowerCase() === v?.toLowerCase());
		function oe(e, t, n) {
			let r = e === "numberOne" && P?.numberOne === void 0 ? "serial" : e, i = t === void 0 ? -1 : b.nativeTimes?.[P?.id + ":" + r] ?? b.at, a = t;
			n !== void 0 && p && p.at > i && (a = n, i = p.at), (v || e === "rarity") && C?.target?.[e] !== void 0 && (C.fieldTimes?.[e] ?? C.at) > i && (a = C.target[e], i = C.fieldTimes?.[e] ?? C.at), e === "rarity" && f?.card && f.fetchedAt > i ? N.rarity = f.card.rarity : a !== void 0 && (N[e] = a);
		}
		oe("serial", P?.serial, p?.card.serial), oe("numberOne", P?.numberOne ?? (P?.serial === void 0 ? void 0 : P.serial === 1), p?.card.serial === void 0 ? void 0 : p.card.serial === 1), oe("variant", P?.finishKnown === !1 ? void 0 : P?.variant, p?.card.variant), oe("rarity", b?.native?.rarity, p?.card.rarity);
		let se = e.variant ?? N.variant, F = se && G(se), ce = F && f?.card?.markets[F], le = f && Math.min(f.freshUntil, f.fetchedAt + Mn.freshnessSeconds * 1e3), I = [_, E].filter((e) => e && (e.freshUntil ?? 0) > k).sort((e, t) => (t.startedAt ?? t.fetchedAt) - (e.startedAt ?? e.fetchedAt))[0], L = I?.startedAt ?? I?.fetchedAt ?? 0, ue = I && Object.values(y?.changes ?? {}).some((e) => e.subjectId === a && e.finish === F && (e.canceled ?? 0) > L && (e.listed ?? 0) <= L), R = s.sales && F ? await gn(a, F) : void 0, de = j && j.copiesKnown !== !1 && D?.source === "collection grid" && !Object.hasOwn(D, "ownershipFinish") && !D.ownership?.ids && (D.ownership?.minimum ?? Infinity) <= j.copies.length;
		return {
			...D?.ownership && D.at >= (b?.at ?? 0) && !de && (D.ownership.ids ? { ownedCount: D.ownership.ids.length } : { ownedMinimum: D.ownership.minimum }),
			copyId: v,
			observedCopy: N,
			native: j,
			observedSales: ee,
			asOf: k,
			history: R && R.at >= (f?.fetchedAt ?? 0) ? {
				...ce,
				...R.history
			} : void 0,
			view: {
				card: f?.card && b?.native?.families && (b.nativeTimes?.families ?? b.at) > f.fetchedAt ? {
					...f.card,
					families: b.native.families
				} : f?.card,
				listings: ue ? void 0 : I?.listings.filter((e) => e.subjectId === a && Date.parse(e.endsAt) > k),
				stale: (le ?? 0) <= k,
				until: le ?? 0,
				listingsUntil: I?.freshUntil
			},
			myLast: w?.startPrice,
			discountKnown: s.discount && !!v && ae !== void 0,
			discountBase: ae === !1 && T ? on(T.listings, r) : void 0
		};
	}));
	if (c && d.some((e) => e.latest || e.listings)) {
		let e = await Nn.connection();
		if (e?.base !== o || e.session?.token !== s?.token || e.session?.blocked || e.session?.playerId !== c || (e.session?.expiresAt ?? 0) <= Date.now()) throw Error("The KosMore Services account changed.");
	}
	return C;
}
function In() {
	chrome.runtime.onMessage.addListener((e, t, n) => e?.op !== "policySnapshots" || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.url?.startsWith("https://kosmora.io/") || !Array.isArray(e.targets) || e.targets.length > 100 || !e.targets.every((e) => e && U(e.subjectId)) || !Array.isArray(e.fields) || !e.fields.every((e) => typeof e == "string") || e.account !== void 0 && !/^[a-z0-9_]{1,24}$/.test(e.account) ? !1 : (Fn(e.targets, new Set(e.fields), e.account, e.threshold, e.minimums).then(n, () => n(null)), !0));
}
// src/shared/release.ts
var Ln = "kosmore.githubRelease", Rn = 18e5;
function zn(e) {
	return typeof e == "string" && /^v?(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(e) && e.replace(/^v/, "").split(".").every((e) => Number(e) <= 65535);
}
function Bn(e) {
	return Math.max(e.attemptedAt === void 0 ? 0 : e.attemptedAt + Rn, e.retryAt ?? 0);
}
// src/release-check.ts
var Vn = "https://api.github.com/repos/SYKRyan/kosmore/releases/latest";
function Hn(e) {
	if (e.status !== 403 && e.status !== 429) return;
	let t = e.headers.get("retry-after"), n = Number(e.headers.get("x-ratelimit-reset")) * 1e3, r = t && /^\d+$/.test(t) ? Date.now() + Number(t) * 1e3 : Date.parse(t ?? ""), i = Math.max(Number.isFinite(r) ? r : 0, Number.isFinite(n) ? n : 0);
	return i > Date.now() ? i : void 0;
}
var Un = class {
	pending;
	async check(e) {
		if (this.pending) return this.pending;
		let t = (await chrome.storage.local.get("kosmore.githubRelease"))["kosmore.githubRelease"] ?? {};
		if (this.pending) return this.pending;
		let n = Date.now();
		return n < (t.retryAt ?? 0) || !e && n < Bn(t) ? t : (this.pending = this.fetchRelease(t, n).finally(() => {
			this.pending = void 0;
		}), this.pending);
	}
	async fetchRelease(e, t) {
		let n = {
			...e,
			attemptedAt: t
		};
		delete n.retryAt, await chrome.storage.local.set({ [Ln]: n });
		try {
			let e = await fetch(Vn, {
				headers: { Accept: "application/vnd.github+json" },
				credentials: "omit",
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(1e4)
			});
			if (!e.ok) {
				let t = Hn(e);
				throw t && (n.retryAt = t), Error("Release request failed");
			}
			let t = await e.json();
			if (t?.draft !== !1 || t.prerelease !== !1 || !zn(t.tag_name)) throw Error("Invalid release");
			n.tag = t.tag_name, n.checkedAt = Date.now(), delete n.failed;
		} catch {
			n.failed = !0;
		}
		return await chrome.storage.local.set({ [Ln]: n }), n;
	}
}, Wn = "kosmore.tooltipWindow.session", Gn = "kosmore.tooltipWindow.size", Kn = "kosmore.tooltipWindow.scale", qn = "tooltip.html";
// src/tooltip-window-background.ts
function Jn() {
	let e = Promise.resolve();
	function t(t) {
		let n = e.then(t);
		return e = n.then(() => {}, () => {}), n;
	}
	async function n() {
		return (await chrome.storage.session.get(Wn))[Wn];
	}
	async function r(e) {
		let t = await chrome.tabs.query({ url: "https://kosmora.io/*" });
		for (let n of t) n.id !== void 0 && chrome.tabs.sendMessage(n.id, {
			op: "tooltipWindowMode",
			active: e
		}, { frameId: 0 }).catch(() => {});
	}
	async function i() {
		await chrome.storage.session.remove(Wn), await r(!1);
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
		let r = Dt(e[X].newValue), a = Dt(e[X].oldValue);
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
		}, e.maximized = r, await chrome.storage.local.set({ [Gn]: {
			width: a,
			height: o,
			resized: !0,
			...r && { maximized: r }
		} }), await chrome.storage.session.set({ [Wn]: e }));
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
		let u = a.url?.startsWith("https://kosmora.io/"), d = a.url?.split("#")[0] === chrome.runtime.getURL("options.html"), f = a.url === chrome.runtime.getURL(qn);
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
					Gn,
					Kn
				]), r = Dt(n[X]);
				if (!d && (!r.enablePopOuts || r.popOutMode === "pictureInPicture" != (typeof e.instance == "string"))) throw Error("Pop-out settings have changed. Open the tooltip again.");
				let i = n[Gn], a = i?.resized === !0 && Number.isInteger(i.width) && i.width > 0 && Number.isInteger(i.height) && i.height > 0, o = a ? i : {
					width: Math.max(1, Math.round(e.width)),
					height: Math.max(1, Math.round(e.height))
				}, c = n[Kn], f = typeof c == "number" && Number.isInteger(c) && c >= 20 && c <= 200 ? c : e.scale;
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
						url: chrome.runtime.getURL(qn),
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
				m && await chrome.storage.local.set({ [Kn]: t.scale }), await chrome.storage.session.set({ [Wn]: t });
			} catch (e) {
				throw m && t.mode !== "pictureInPicture" && await chrome.windows.remove(t.windowId).catch(() => {}), e;
			}
			return m && await r(!0), !0;
		}).then((e) => l({ value: e }), (e) => l({ error: W(e) })), !0;
	});
}
// src/background.ts
Jn();
var Yn = new Un();
kn(), In(), zt(tn()), chrome.runtime.onInstalled.addListener(() => {
	At(async () => {
		let e = (await chrome.storage.local.get(X))[X];
		if (e !== void 0 && (!e || typeof e != "object" || !("schemaVersion" in e) || e.schemaVersion !== 1)) return;
		let t = e, { salesPricingPolicies: n, hasHadPricingPolicy: r, highlightPolicies: i, hasHadHighlightPolicy: a, salesPricingFunctions: o } = Ot(t);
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
var Xn = Promise.resolve();
chrome.runtime.onMessage.addListener((e, t, n) => !["collectionViewChange", "tradeNotesPin"].includes(e?.op) || t.id !== chrome.runtime.id || t.frameId !== 0 || !t.tab || !t.url?.startsWith("https://kosmora.io/") ? !1 : (At(async () => {
	let t = await kt();
	if (e.op === "collectionViewChange") fe(t, e.change);
	else if (typeof e.pinned == "boolean") t.tradeNotesPinned = e.pinned;
	else throw Error("Invalid pin setting.");
	await jt(t);
}).then(() => n({ ok: !0 }), (e) => n({
	ok: !1,
	error: W(e)
})), !0)), chrome.tabs.onZoomChange.addListener(({ tabId: e, newZoomFactor: t }) => {
	chrome.tabs.sendMessage(e, {
		op: "browserZoomChanged",
		zoom: t
	}).catch(() => {});
}), chrome.tabs.onRemoved.addListener((e) => {
	Xn = Xn.then(() => chrome.storage.session.remove([`${h}${e}`, `${_}${e}`])).catch(() => {});
}), chrome.action.onClicked.addListener(() => {
	chrome.runtime.openOptionsPage();
}), chrome.runtime.onMessage.addListener((e, t, n) => {
	if (t.id !== chrome.runtime.id || !Qe(e)) return !1;
	let r = t.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL("options.html"), i = !!t.tab && t.url?.startsWith("https://kosmora.io/");
	if (e.op === "setTooltipScale" && i && t.frameId === 0) return At(async () => {
		let t = await kt();
		if (e.view) {
			let { account: n, id: r } = e.view, i = t.collectionViews[n]?.views.find((e) => e.id === r);
			if (!t.collectionViewsEnabled || !i?.enabled || !i.tooltip?.enabled) throw Error("This collection view no longer uses custom tooltip settings.");
			i.tooltip.settings.tooltipUiScale = e.percent;
		} else t.tooltipUiScale = e.percent;
		await jt(t);
	}).then(() => n({
		requestId: e.requestId,
		ok: !0
	}), (t) => n({
		requestId: e.requestId,
		ok: !1,
		error: W(t)
	})), !0;
	if (e.op === "checkRelease") return !r && !(i && t.frameId === 0) ? !1 : (Yn.check(r).then((t) => n({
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
		let r = e.op === "friendPopupState" || e.op === "friendPopupLayout", i = `${r ? _ : h}${t.tab.id}`, a = Xn.then(async () => {
			let t = (await chrome.storage.session.get(i))[i], n = y(t), a = t && typeof t == "object" && "pinned" in t && typeof t.pinned == "boolean";
			if (!r && !a) {
				let e = y((await chrome.storage.local.get(g))[g]);
				n = {
					...n,
					pinned: e.pinned,
					position: e.position
				}, await chrome.storage.session.set({ [i]: n });
			}
			if (e.op === "popupState" || e.op === "friendPopupState") return n;
			if (e.op === "popupActive") return await chrome.storage.local.set({ [g]: {
				pinned: n.pinned,
				position: n.position
			} }), n;
			let o = e.change, s = e.op === "popupLayout" ? e.view : void 0;
			return o.tab !== void 0 && (n.tab = o.tab), o.pinned !== void 0 && (n.pinned = o.pinned), o.position && !s && (n.position = v(o.position)), await chrome.storage.session.set({ [i]: n }), !r && (o.pinned !== void 0 || o.position && !s) && await chrome.storage.local.set({ [g]: {
				pinned: n.pinned,
				position: n.position
			} }), (o.position || o.width !== void 0 || o.height !== void 0) && await At(async () => {
				let e = await kt();
				if (s) {
					let t = e.collectionViews[s.account]?.views.find((e) => e.id === s.id);
					if (e.collectionViewsEnabled && t?.enabled && t.tooltip?.enabled) {
						let n = t.tooltip.settings;
						o.position && (n.popupPosition = v(o.position)), o.width !== void 0 && (n.popupWidth = Math.round(o.width)), o.height !== void 0 && (n.popupHeight = Math.round(o.height)), await jt(e);
					}
				} else o.position && (e[r ? "friendTooltipPosition" : "popupPosition"] = v(o.position)), o.width !== void 0 && (e[r ? "friendTooltipWidth" : "popupWidth"] = Math.round(o.width)), o.height !== void 0 && (e[r ? "friendTooltipHeight" : "popupHeight"] = Math.round(o.height)), await jt(e);
			}), n;
		});
		return Xn = a.then(() => {}, () => {}), a.then((t) => n({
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
			return (await Promise.allSettled(t.filter((e) => e.id !== void 0).map(async (t) => {
				let n = await chrome.tabs.sendMessage(t.id, {
					requestId: e.requestId,
					op: "session"
				});
				if (!n?.ok || n.requestId !== e.requestId) throw Error("Game tab unavailable.");
				return {
					tabId: t.id,
					account: n.data
				};
			}))).flatMap((e) => e.status === "fulfilled" ? [e.value] : []);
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

//# sourceMappingURL=background.js.map