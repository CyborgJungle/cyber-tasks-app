/** Brand palette, taken from the logo. */
export const BRAND = {
  cream: "#fae7a2",
  violet: "#9b82f7",
  black: "#000000",
} as const;

/**
 * Logo artwork on a 100×100 grid: a cream card, a violet card and a black card
 * stacked like a deck, with a white check on the front card.
 * `bleed` variants run past the edges so the art can sit inside a larger
 * (maskable) canvas without showing the cards' outer corners.
 */
export const LOGO_PATHS = {
  violet: "M0 37 C0 28.5 6 23.6 15 23.2 L100 27.5 V100 H0 Z",
  violetBleed: "M-30 20.9 L130 29 V130 H-30 Z",
  black: "M0 71 C0 63 5 58.6 13 57.9 L84 50.6 C93 49.7 100 55 100 64 V100 H0 Z",
  blackBleed: "M-30 62.3 L130 45.9 V130 H-30 Z",
  check: "M14 79.5 L23.5 88.5 L41 69.5",
} as const;

export const LOGO_CHECK_WIDTH = 6.4;
export const LOGO_RADIUS = 24;
