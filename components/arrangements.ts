/**
 * Hand-placed collage arrangements for 1 to 6 instruments. Not a grid: each count has its own
 * composition, the hero (slot 0) leads near the centre and the rest sit off-axis, tilted,
 * allowed to overlap a little like cut-outs taped down.
 *
 * x, y: centre as a share of the stage width and height.
 * size: side of the square as a share of the stage's shorter side.
 * turn: rotation in degrees.
 */
export interface Slot {
  x: number;
  y: number;
  size: number;
  turn: number;
}

const s = (x: number, y: number, size: number, turn: number): Slot => ({ x, y, size, turn });

/** Wide stages: the hero sits dead centre, the rest spread left and right of it. */
const LANDSCAPE: Slot[][] = [
  [s(0.5, 0.5, 0.94, 0)],
  [s(0.5, 0.5, 0.9, 0), s(0.14, 0.38, 0.4, -4)],
  [s(0.5, 0.5, 0.86, 0), s(0.14, 0.3, 0.38, -5), s(0.86, 0.68, 0.38, 4)],
  [s(0.5, 0.5, 0.84, 0), s(0.14, 0.24, 0.34, -5), s(0.86, 0.26, 0.34, 4), s(0.16, 0.78, 0.34, 3)],
  [
    s(0.5, 0.5, 0.82, 0),
    s(0.13, 0.22, 0.34, -5),
    s(0.87, 0.24, 0.33, 4),
    s(0.15, 0.78, 0.34, 3),
    s(0.85, 0.78, 0.35, -3),
  ],
  [
    s(0.5, 0.5, 0.8, 0),
    s(0.11, 0.2, 0.32, -5),
    s(0.89, 0.21, 0.31, 4),
    s(0.13, 0.8, 0.32, 3),
    s(0.88, 0.8, 0.32, -3),
    s(0.22, 0.5, 0.24, 2),
  ],
];

/** Tall stages: the hero sits in the horizontal centre, the rest stack above and below it. */
const PORTRAIT: Slot[][] = [
  [s(0.5, 0.5, 0.92, 0)],
  [s(0.5, 0.6, 0.82, 0), s(0.26, 0.17, 0.4, -4)],
  [s(0.5, 0.52, 0.74, 0), s(0.24, 0.14, 0.38, -5), s(0.76, 0.87, 0.38, 4)],
  [s(0.5, 0.52, 0.68, 0), s(0.24, 0.13, 0.36, -5), s(0.77, 0.15, 0.34, 4), s(0.25, 0.88, 0.36, 3)],
  [
    s(0.5, 0.51, 0.64, 0),
    s(0.24, 0.13, 0.36, -5),
    s(0.77, 0.14, 0.34, 4),
    s(0.25, 0.88, 0.36, 3),
    s(0.76, 0.89, 0.34, -3),
  ],
  [
    s(0.5, 0.52, 0.58, 0),
    s(0.18, 0.13, 0.3, -5),
    s(0.82, 0.13, 0.29, 4),
    s(0.27, 0.88, 0.32, 3),
    s(0.74, 0.89, 0.31, -3),
    s(0.5, 0.11, 0.26, 2),
  ],
];

export const MAX_INSTRUMENTS = 6;

export interface Placed {
  x: number;
  y: number;
  /** Side of the square, in pixels. */
  side: number;
  turn: number;
}

/**
 * Where each instrument goes on a stage of this size, hero first.
 * Sizes are capped by the real space, so on squarish stages the hero keeps the middle
 * and the others keep the side (or top and bottom) bands instead of piling onto it.
 */
export function arrangement(count: number, width: number, height: number): Placed[] {
  const n = Math.min(MAX_INSTRUMENTS, Math.max(1, count));
  const wide = width >= height;
  const unit = Math.min(width, height);
  return (wide ? LANDSCAPE : PORTRAIT)[n - 1].map((slot, i) => {
    let side = slot.size * unit;
    if (n > 1) {
      const heroCap = wide ? 0.46 * width : (n === 2 ? 0.6 : 0.52) * height;
      const restCap = (wide ? 0.2 : 0.22) * (wide ? width : height);
      side = Math.min(side, i === 0 ? heroCap : restCap);
    }
    return { x: slot.x * width, y: slot.y * height, side, turn: slot.turn };
  });
}
