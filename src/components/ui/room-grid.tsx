/**
 * Hairlines running back to one vanishing point: the room behind the 404. Drawn in a 100 × 100 box
 * stretched to the screen (preserveAspectRatio none): a stretch keeps straight lines straight and
 * keeps their ratios, so it stays a true perspective room at any size. Solid ink at low opacity,
 * hard edges, nothing moves (no gradients, no fades).
 */

type Room = { vx: number; vy: number; k: number; nx: number; ny: number; rings: number };

/** Every line of the room as [x1, y1, x2, y2]. */
function roomLines({ vx, vy, k, nx, ny, rings }: Room): number[][] {
  const at = (x: number, y: number, s: number) => [vx + (x - vx) * s, vy + (y - vy) * s];
  const out: number[][] = [];
  // Rays from the screen's edges to the back wall.
  for (let i = 0; i <= nx; i++) {
    const x = (100 * i) / nx;
    out.push([x, 0, ...at(x, 0, k)], [x, 100, ...at(x, 100, k)]);
  }
  for (let j = 1; j < ny; j++) {
    const y = (100 * j) / ny;
    out.push([0, y, ...at(0, y, k)], [100, y, ...at(100, y, k)]);
  }
  // Depth rings, closer together as they recede.
  for (let r = 1; r <= rings; r++) {
    const s = 1 / (1 + (r / rings) * (1 / k - 1));
    const [x0, y0] = at(0, 0, s);
    const [x1, y1] = at(100, 100, s);
    out.push([x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]);
  }
  // The back wall's own grid.
  const [bx0, by0] = at(0, 0, k);
  const [bx1, by1] = at(100, 100, k);
  for (let i = 1; i < nx; i++) {
    const x = bx0 + ((bx1 - bx0) * i) / nx;
    out.push([x, by0, x, by1]);
  }
  for (let j = 1; j < ny; j++) {
    const y = by0 + ((by1 - by0) * j) / ny;
    out.push([bx0, y, bx1, y]);
  }
  return out;
}

function Lines({ lines, className }: { lines: number[][]; className: string }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={className} aria-hidden focusable="false">
      <g stroke="currentColor" strokeWidth={1} fill="none">
        {lines.map(([x1, y1, x2, y2], i) => (
          <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
    </svg>
  );
}

const WIDE = roomLines({ vx: 50, vy: 40, k: 0.26, nx: 10, ny: 6, rings: 6 });
const TALL = roomLines({ vx: 50, vy: 40, k: 0.26, nx: 4, ny: 9, rings: 6 });

/** Fills its positioned parent; phones get a narrower room (fewer columns, more rows). */
export function RoomGrid({ className = "text-ink/[0.13]" }: { className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none absolute inset-0 ${className}`}>
      <Lines lines={TALL} className="absolute inset-0 size-full md:hidden" />
      <Lines lines={WIDE} className="absolute inset-0 hidden size-full md:block" />
    </div>
  );
}
