import type { FrontKind } from '../weather/fronts';

export const FRONT_COLOURS = { cold: '#2563eb', warm: '#dc2626', occluded: '#9333ea' };

const { cold, warm, occluded } = FRONT_COLOURS;
const TRIANGLE = 'M-6 0L0 -9L6 0Z';
const HALF_ROUND = 'M-6 0A6 6 0 0 1 6 0Z';

/** Symbols along a front, centred on the line and pointing up, which is left of the direction the line is drawn in. */
export const FRONT_SHAPES: Record<FrontKind, { width: number; shapes: Array<{ d: string; x: number; colour: string; flip?: boolean }> }> = {
  cold: { width: 14, shapes: [{ d: TRIANGLE, x: 0, colour: cold }] },
  warm: { width: 14, shapes: [{ d: HALF_ROUND, x: 0, colour: warm }] },
  stationary: {
    width: 42,
    shapes: [
      { d: TRIANGLE, x: -14, colour: cold },
      { d: HALF_ROUND, x: 14, colour: warm, flip: true },
    ],
  },
  occluded: {
    width: 32,
    shapes: [
      { d: TRIANGLE, x: -9, colour: occluded },
      { d: HALF_ROUND, x: 9, colour: occluded },
    ],
  },
};

const HEIGHT = 20;
export const ICON_SCALE = 2;

export function frontIcon(kind: FrontKind): ImageData {
  const { width, shapes } = FRONT_SHAPES[kind];
  const canvas = document.createElement('canvas');
  canvas.width = width * ICON_SCALE;
  canvas.height = HEIGHT * ICON_SCALE;
  const ctx = canvas.getContext('2d')!;
  for (const s of shapes) {
    ctx.setTransform(ICON_SCALE, 0, 0, (s.flip ? -1 : 1) * ICON_SCALE, (width / 2 + s.x) * ICON_SCALE, (HEIGHT / 2) * ICON_SCALE);
    ctx.fillStyle = s.colour;
    ctx.fill(new Path2D(s.d));
  }
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}
