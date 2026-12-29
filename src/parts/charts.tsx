import { useState, type KeyboardEvent } from 'react';
import { ordinal, type Result, type TagRecord } from '../stats.ts';
import { count, dayName, shortDay, widthOf } from '../words.ts';

// ---------- The spider web ----------

const LABEL_WIDTH = 92; // What fits beside the web, on the narrowest phone too.

/** Splits a long type over two lines, and shortens it if that's still too long to fit beside the web. */
function tagLines(tag: string): string[] {
  const lines = [''];
  for (const word of tag.split(/\s+/)) {
    const last = lines.at(-1)!;
    if (last && `${last} ${word}`.length > 10 && lines.length < 2) lines.push(word);
    else lines[lines.length - 1] = `${last} ${word}`.trim();
  }
  const fits = (line: string) => widthOf(line) <= LABEL_WIDTH;
  return lines.map(line => {
    if (fits(line)) return line;
    const letters = [...line];
    while (letters.length > 1 && !fits(`${letters.join('')}…`)) letters.pop();
    return `${letters.join('').trim()}…`;
  });
}

const RADIUS = 82;

/** One spoke per type of game, and the further out, the more often they win it. */
export function Web({ types, color }: { types: TagRecord[]; color: number }) {
  const at = (index: number, distance: number): [number, number] => {
    const angle = (index / types.length) * 2 * Math.PI - Math.PI / 2;
    return [170 + Math.cos(angle) * distance, 135 + Math.sin(angle) * distance];
  };
  const outline = (distance: (type: TagRecord) => number) => types.map((type, index) => at(index, distance(type)).map(value => value.toFixed(1)).join()).join(' ');
  const reach = ({ plays, wins }: TagRecord) => (wins / plays) * RADIUS;
  const labels = types.map((type, index) => {
    const [x, y] = at(index, RADIUS + 12);
    const lines = [...tagLines(type.tag), `${type.wins} of ${type.plays}`];
    return {
      x,
      lines,
      side: Math.abs(x - 170) < 12 ? 'middle' as const : x > 170 ? 'start' as const : 'end' as const,
      // Labels above the web end where it starts, those below start where it ends, and the rest sit level.
      top: y - ((lines.length - 1) * 15) * (0.5 - (y - 135) / (2 * RADIUS + 24)) + 4,
    };
  });
  // A web with three spokes is shorter than a round one.
  const bottom = Math.max(0, ...labels.map(({ top, lines }) => top + (lines.length - 1) * 15 + 6));
  return (
    <svg className={`web c${color}`} viewBox={`0 0 340 ${Math.ceil(bottom)}`} role="img" aria-label={types.map(({ tag, plays, wins }) => `${tag}: won ${wins} of ${plays}`).join(', ')}>
      {[1, 2, 3, 4].map(ring => <polygon key={ring} className="web-ring" points={outline(() => (RADIUS * ring) / 4)} />)}
      {types.map(({ tag }, index) => {
        const [x2, y2] = at(index, RADIUS);
        return <line key={tag} className="web-ring" x1={170} y1={135} x2={x2} y2={y2} />;
      })}
      <polygon className="web-shape" points={outline(reach)} />
      {types.map((type, index) => {
        const [cx, cy] = at(index, reach(type));
        const { x, lines, side, top } = labels[index];
        return [
          <circle key={`${type.tag} dot`} className="web-dot" cx={cx} cy={cy} r={5} />,
          <text key={type.tag} textAnchor={side}>
            {lines.map((line, row) => <tspan key={row} x={x} y={top + row * 15} className={row === lines.length - 1 ? 'web-count' : ''}>{line}</tspan>)}
          </text>,
        ];
      })}
    </svg>
  );
}

// ---------- How someone does in one game ----------

export type ProgressKind = 'place' | 'score';

interface ProgressProps {
  /** Oldest first, all of them with a place or a score, whichever is shown. */
  results: Result[];
  kind: ProgressKind;
  lowest: boolean;
  color: number;
}

const [RIGHT, TOP, BOTTOM] = [326, 16, 134];

/** A line through their latest results, with words about the one that's picked. Up is always better. */
export function Progress({ results, kind, lowest, color }: ProgressProps) {
  const [picked, pick] = useState(results.length - 1);
  const several = results.length > 1;

  const words = (value: number) => (kind === 'place' ? ordinal(value) : value.toLocaleString('en'));
  const values = results.map(result => result[kind]!);
  let [best, worst] = kind === 'place' ? [1, Math.max(...results.map(({ players }) => players))] : [Math.max(...values), Math.min(...values)];
  if (kind === 'score' && lowest) [best, worst] = [worst, best];
  if (best === worst) [best, worst] = lowest ? [best - 1, worst + 1] : [best + 1, worst - 1];
  const lines = kind === 'place' && worst <= 6
    ? Array.from({ length: worst }, (_, index) => index + 1)
    : [...new Set([best, Math.round((best + worst) / 2), worst])].filter(value => value >= Math.min(best, worst) && value <= Math.max(best, worst));
  const left = Math.max(48, ...lines.map(value => Math.ceil(widthOf(words(value))) + 12)); // Room for the longest label.
  const x = (index: number) => (several ? left + 12 + (index / (results.length - 1)) * (RIGHT - left - 24) : (left + RIGHT) / 2);
  const y = (value: number) => TOP + ((best - value) / (best - worst)) * (BOTTOM - TOP);
  // Dots are small, so the whole column above and below one answers for it.
  const width = several ? (RIGHT - left - 24) / (results.length - 1) : RIGHT - left;

  const { date, place, score, players } = results[picked];
  const parts = [place && `${ordinal(place)} of ${players}`, score !== null && count(score, 'point')];
  const note = `${dayName(date)}: ${parts.filter(Boolean).join(', ')}.${several ? '' : ' Play it again to start a line.'}`;

  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowLeft: picked - 1, ArrowDown: picked - 1, ArrowRight: picked + 1, ArrowUp: picked + 1, Home: 0, End: results.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (results[to]) pick(to);
  };
  // The arrow keys step through the results.
  const says = several
    ? { role: 'slider', tabIndex: 0, 'aria-label': 'Results, oldest first', 'aria-valuemin': 1, 'aria-valuemax': results.length, 'aria-valuenow': picked + 1, 'aria-valuetext': note, onKeyDown }
    : { role: 'img', 'aria-label': `${dayName(date)}: ${words(values[0])}` };
  return (
    <>
      <div id="progress-chart">
        <svg className={`progress c${color}`} viewBox="0 0 340 166" {...says}>
          {lines.map(value => [
            <line key={value} className="web-ring" x1={left} x2={RIGHT} y1={y(value)} y2={y(value)} />,
            <text key={`${value} label`} x={left - 8} y={y(value) + 5} textAnchor="end" className="web-count">{words(value)}</text>,
          ])}
          <polyline className="progress-line" points={values.map((value, index) => `${x(index)},${y(value)}`).join(' ')} />
          {values.map((value, index) => <circle key={index} className="web-dot" cx={x(index)} cy={y(value)} r={index === picked ? 9 : 6} />)}
          {results.map((_, index) => <rect key={index} className="progress-hit" x={x(index) - width / 2} y={0} width={width} height={166} onPointerEnter={() => pick(index)} onClick={() => pick(index)} />)}
          {several ? (
            <>
              <text x={left} y={162} textAnchor="start" className="web-count">{shortDay(results[0].date)}</text>
              <text x={RIGHT} y={162} textAnchor="end" className="web-count">{shortDay(results.at(-1)!.date)}</text>
            </>
          ) : <text x={x(0)} y={162} textAnchor="middle" className="web-count">{shortDay(date)}</text>}
        </svg>
      </div>
      <p id="progress-note" className="progress-note">{note}</p>
    </>
  );
}
