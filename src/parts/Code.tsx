import { encode } from 'uqr';

/** A code that opens a link when someone points a phone's camera at it. It's made here, so the link never goes anywhere else. */
export function Code({ id, link, label }: { id: string; link: string; label: string }) {
  // The lowest correction makes the biggest squares, which read best from a distance. The border of four is what cameras need.
  const { data, size } = encode(link, { ecc: 'L', border: 4 });
  const squares = data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ''))).join('');
  return (
    <svg id={id} className="code" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <path className="code-paper" d={`M0 0h${size}v${size}H0z`} />
      <path d={squares} />
    </svg>
  );
}
