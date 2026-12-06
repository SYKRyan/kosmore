import symbols from "../assets/material/symbols.codepoints?raw";
import classic from "../assets/material/icons.codepoints?raw";
import additional from "../assets/material/additional.codepoints?raw";
import { DEFAULT_VIEW_ICON } from "../shared/collection-views";
import { el } from "./ui";

// Fonts and matching codepoint tables from google/material-design-icons,
// revision 10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7. License ships with the fonts.
const faces = [
  {
    family: "KosMore Material Symbols",
    file: "symbols-outlined.woff2",
    catalog: symbols,
  },
  {
    family: "KosMore Material Icons",
    file: "icons-regular.ttf",
    catalog: classic,
  },
  // Remaining names unique to the other classic styles, all present in Two Tone.
  {
    family: "KosMore Material Two Tone",
    file: "icons-two-tone.otf",
    catalog: additional,
  },
];
type Glyph = { face: (typeof faces)[number]; character: string };
let catalog: Map<string, Glyph> | undefined;
const loading = new Map<string, Promise<void>>();

export function materialGlyph(name: string) {
  if (!catalog) {
    catalog = new Map();
    for (const face of faces) {
      for (const line of face.catalog.trim().split(/\r?\n/)) {
        const [key, hex] = line.split(/\s+/);
        if (!catalog.has(key))
          catalog.set(key, {
            face,
            character: String.fromCodePoint(parseInt(hex, 16)),
          });
      }
    }
  }
  return catalog.get(name);
}

function loadFont(face: Glyph["face"]) {
  let pending = loading.get(face.file);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(
        chrome.runtime.getURL("fonts/material/" + face.file),
      );
      if (!response.ok)
        throw new Error("Could not load the Material icon font.");
      const font = new FontFace(face.family, await response.arrayBuffer());
      document.fonts.add(await font.load());
    })().catch((error) => {
      loading.delete(face.file);
      throw error;
    });
    loading.set(face.file, pending);
  }
  return pending;
}

export function materialIcon(name = DEFAULT_VIEW_ICON) {
  const glyph = materialGlyph(name) ?? materialGlyph(DEFAULT_VIEW_ICON)!;
  const icon = el("span", "kmv-icon", glyph.character);
  icon.setAttribute("aria-hidden", "true");
  icon.style.fontFamily = '"' + glyph.face.family + '"';
  icon.dataset.icon = name;
  icon.style.visibility = "hidden";
  void loadFont(glyph.face).then(
    () => {
      icon.style.visibility = "";
    },
    () => {},
  );
  return icon;
}
