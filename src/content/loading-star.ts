import { el } from "./ui";

export function loadingStar() {
  const star = el("span", "kosmore-star");
  star.setAttribute("aria-hidden", "true");
  return star;
}

export const loadingStarCss = `
  .kosmore-star {
    display:inline-block;width:14px;height:14px;background:currentColor;
    clip-path:polygon(50% 0,62% 38%,100% 50%,62% 62%,50% 100%,38% 62%,0 50%,38% 38%);
    vertical-align:calc(0.5cap - 7px);
  }
  :host([data-loading]) .kosmore-star, button[aria-busy="true"] > .kosmore-star { animation:spin 1s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  @media (prefers-reduced-motion:reduce) {
    :host([data-loading]) .kosmore-star, button[aria-busy="true"] > .kosmore-star { animation:none; }
  }
`;
