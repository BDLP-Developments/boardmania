import type { Look } from './types.ts';

/** What the picture shows. It never has the group's link, so whoever sees it can't change the games. */
export interface RecapCard {
  name: string;
  /** Which stretch it's about, such as "All time" or "Game night, Tue, Dec 30". */
  when: string;
  count: string;
  awards: { title: string; headline: string; words: string; best: boolean; pieces: { look: Look; initial: string }[] }[];
}

/** How wide some text is in a font, such as `measure('Sam', '600 34px Nunito')`. */
export type Measure = (text: string, font: string) => number;

// Upright, as wide as phones show pictures sharply, and no taller than a group chat shows without cropping.
export const WIDTH = 1080;
export const MOST_HEIGHT = 1350;
const MARGIN = 64;
const PAD = 28;
const PIECES_WIDTH = 170;
const CARD_X = MARGIN;
const CARD_WIDTH = WIDTH - 2 * MARGIN;
const TEXT_X = CARD_X + PAD + PIECES_WIDTH + 24;
const TEXT_WIDTH = CARD_X + CARD_WIDTH - PAD - TEXT_X;
const CARD_GAP = 20;
const FOOTER = 112;
const FEWEST_HEIGHT = 640;

const TITLE = "'Lilita One', 'Arial Rounded MT Bold', 'Arial Black', sans-serif";
const BODY = 'Nunito, system-ui, sans-serif';
export const FONTS = {
  when: `800 32px ${BODY}`,
  name: (size: number) => `400 ${size}px ${TITLE}`,
  count: `700 36px ${BODY}`,
  title: `800 30px ${BODY}`,
  headline: `400 54px ${TITLE}`,
  words: `600 34px ${BODY}`,
  initial: `400 17px ${TITLE}`,
  brand: `400 40px ${TITLE}`,
};
const LINE = { when: 40, count: 46, title: 38, headline: 60, words: 44 };
const NAME_SIZES = [88, 80, 72, 64, 56];

/**
 * Breaks text into lines no wider than `width`, between words. Only a word longer than a whole line is split. Past
 * `most` lines, the last one ends with an ellipsis after a whole word.
 */
export function wrap(text: string, width: number, font: string, measure: Measure, most = Infinity): { lines: string[]; split: boolean } {
  const fits = (line: string) => measure(line, font) <= width;
  const lines: string[] = [];
  let split = false;
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const tried = line ? `${line} ${word}` : word;
    if (fits(tried)) { line = tried; continue; }
    if (line) lines.push(line);
    line = word;
    if (fits(word)) continue;
    split = true;
    line = '';
    for (const letter of word) {
      if (line && !fits(line + letter)) { lines.push(line); line = ''; }
      line += letter;
    }
  }
  if (line) lines.push(line);
  if (lines.length <= most) return { lines, split };
  const kept = lines.slice(0, most);
  let last = kept[most - 1];
  while (last.includes(' ') && !fits(`${last}…`)) last = last.slice(0, last.lastIndexOf(' '));
  while (last.length > 1 && !fits(`${last}…`)) last = [...last].slice(0, -1).join('');
  kept[most - 1] = `${last.replace(/[\s,.;:–-]+$/, '')}…`;
  return { lines: kept, split };
}

export interface Laid {
  height: number;
  when: string[];
  nameSize: number;
  name: string[];
  count: string[];
  cardsAt: number;
  cards: { y: number; height: number; title: string[]; headline: string[]; words: string[]; best: boolean; pieces: RecapCard['awards'][number]['pieces'] }[];
}

/** Where everything goes. As many awards as fit, in their order, which puts the best ones first. */
export function layOut(card: RecapCard, measure: Measure): Laid {
  const width = WIDTH - 2 * MARGIN;
  const when = wrap(card.when.toUpperCase(), width, FONTS.when, measure, 2).lines;
  // The biggest size that keeps the name to two lines without splitting a word.
  const nameSize = NAME_SIZES.find(size => {
    const { lines, split } = wrap(card.name, width, FONTS.name(size), measure);
    return lines.length <= 2 && !split;
  }) ?? NAME_SIZES.at(-1)!;
  const name = wrap(card.name, width, FONTS.name(nameSize), measure, 2).lines;
  const count = wrap(card.count, width, FONTS.count, measure, 2).lines;
  const cardsAt = MARGIN + when.length * LINE.when + 10 + name.length * Math.round(nameSize * 1.05) + 8 + count.length * LINE.count + 32;

  const cards: Laid['cards'] = [];
  let y = cardsAt;
  for (const award of card.awards) {
    const title = wrap(award.title, TEXT_WIDTH, FONTS.title, measure, 2).lines;
    const headline = wrap(award.headline, TEXT_WIDTH, FONTS.headline, measure, 2).lines;
    const words = wrap(award.words, TEXT_WIDTH, FONTS.words, measure, 4).lines;
    const text = title.length * LINE.title + 4 + headline.length * LINE.headline + 6 + words.length * LINE.words;
    const height = Math.max(2 * PAD + text, 200);
    // The first one always goes in. It can't be too tall, with its lines cut short.
    if (cards.length && y + height + FOOTER > MOST_HEIGHT) break;
    cards.push({ y, height, title, headline, words, best: award.best, pieces: award.pieces });
    y += height + CARD_GAP;
  }
  return { height: Math.max(FEWEST_HEIGHT, y - (cards.length ? CARD_GAP : 0) + FOOTER), when, nameSize, name, count, cardsAt, cards };
}

// The same as .c0 to .c7 in styles.css: face, side, and the letter on it.
const COLORS = [
  ['#ea3546', '#a81a2b', '#fff'], ['#2378ff', '#0f4fbb', '#fff'], ['#17a05a', '#0b6e3b', '#fff'], ['#ff8b1f', '#c45c00', '#2b1740'],
  ['#8a4bff', '#5a22bd', '#fff'], ['#ff6fb0', '#cc3a7f', '#2b1740'], ['#1cc2c9', '#0a8389', '#2b1740'], ['#4b4260', '#261f35', '#fff'],
];
const INK = '#2b1740';
const VIOLET = '#5a2bd6';
const LILAC = '#e6dcff';
const TABLE = '#ffd02e';
// In the order of the shapes, #shape-0 to #shape-5 in index.html.
const SHAPE_IDS = ['pawn', 'tower', 'house', 'timer', 'meeple', 'cat'];

/** The outlines in index.html, so the pieces look as they do on the page. */
const outline = (id: string) => new Path2D(document.getElementById(id)?.getAttribute('d') ?? '');

function drawPiece(context: CanvasRenderingContext2D, { look, initial }: { look: Look; initial: string }, x: number, y: number, scale: number, crowned: boolean) {
  const [face, side, letter] = COLORS[look.color] ?? COLORS[0];
  const shape = outline(SHAPE_IDS[look.shape] ?? SHAPE_IDS[0]);
  context.save();
  context.translate(x, y + 16 * scale); // Its box starts 16 above the shape, to leave room for a crown.
  context.scale(scale, scale);
  context.lineWidth = 3;
  context.lineJoin = 'round';
  for (const [color, down] of [[side, 3], [face, 0]] as const) {
    context.save();
    context.translate(0, down);
    context.fillStyle = context.strokeStyle = color;
    context.fill(shape);
    context.stroke(shape);
    context.restore();
  }
  context.fillStyle = letter;
  context.font = FONTS.initial;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillText(initial, 20, 43);
  if (crowned) {
    const crown = new Path2D(document.querySelector('#crown path')?.getAttribute('d') ?? '');
    context.fillStyle = '#ffc61a';
    context.strokeStyle = INK;
    context.lineWidth = 2.5;
    context.fill(crown);
    context.stroke(crown);
  }
  context.restore();
}

function drawDie(context: CanvasRenderingContext2D, x: number, y: number, scale: number) {
  context.save();
  context.translate(x, y);
  context.scale(scale, scale);
  context.fillStyle = '#c9b8f5';
  context.beginPath();
  context.roundRect(0, 4, 48, 48, 12);
  context.fill();
  context.fillStyle = '#fff';
  context.beginPath();
  context.roundRect(0, 0, 48, 48, 12);
  context.fill();
  context.fillStyle = INK;
  for (const [cx, cy] of [[14, 14], [34, 14], [24, 24], [14, 34], [34, 34]]) {
    context.beginPath();
    context.arc(cx, cy, 4.5, 0, 2 * Math.PI);
    context.fill();
  }
  context.restore();
}

/** Pieces side by side and overlapping a little, as on the recap page, shrunk to fit if many share an award. */
function drawPieces(context: CanvasRenderingContext2D, laid: Laid['cards'][number]) {
  const middle = laid.y + laid.height / 2;
  const left = CARD_X + PAD;
  if (!laid.pieces.length) {
    drawDie(context, left + (PIECES_WIDTH - 96) / 2, middle - 52, 2);
    return;
  }
  const many = laid.pieces.length;
  const overlap = many >= 3 ? 0.47 : 0.74;
  let scale = 1.9;
  const across = (s: number) => 40 * s * (1 + (many - 1) * overlap);
  if (across(scale) > PIECES_WIDTH) scale = PIECES_WIDTH / across(1);
  const start = left + (PIECES_WIDTH - across(scale)) / 2;
  laid.pieces.forEach((piece, at) => drawPiece(context, piece, start + at * 40 * scale * overlap, middle - 35 * scale, scale, laid.best));
}

function drawLines(context: CanvasRenderingContext2D, lines: string[], font: string, color: string, x: number, y: number, height: number) {
  context.font = font;
  context.fillStyle = color;
  lines.forEach((line, at) => context.fillText(line, x, y + at * height));
  return y + lines.length * height;
}

/** Draws the recap. Fonts have to be loaded first, or the canvas uses others. */
export function drawRecap(card: RecapCard): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const measuring = canvas.getContext('2d')!;
  const measure: Measure = (text, font) => {
    measuring.font = font;
    return measuring.measureText(text).width;
  };
  const laid = layOut(card, measure);
  canvas.width = WIDTH;
  canvas.height = laid.height;
  const context = canvas.getContext('2d')!;
  context.fillStyle = VIOLET;
  context.fillRect(0, 0, WIDTH, laid.height);
  context.textBaseline = 'top';
  context.textAlign = 'left';

  let y = drawLines(context, laid.when, FONTS.when, LILAC, MARGIN, MARGIN, LINE.when) + 10;
  y = drawLines(context, laid.name, FONTS.name(laid.nameSize), '#fff', MARGIN, y, Math.round(laid.nameSize * 1.05)) + 8;
  drawLines(context, laid.count, FONTS.count, LILAC, MARGIN, y, LINE.count);

  for (const award of laid.cards) {
    context.fillStyle = award.best ? TABLE : '#f3eeff';
    context.beginPath();
    context.roundRect(CARD_X, award.y, CARD_WIDTH, award.height, 36);
    context.fill();
    drawPieces(context, award);
    context.textBaseline = 'top';
    context.textAlign = 'left';
    const text = award.title.length * LINE.title + 4 + award.headline.length * LINE.headline + 6 + award.words.length * LINE.words;
    let at = award.y + (award.height - text) / 2;
    at = drawLines(context, award.title, FONTS.title, award.best ? INK : '#6a5a7c', TEXT_X, at, LINE.title) + 4;
    at = drawLines(context, award.headline, FONTS.headline, INK, TEXT_X, at, LINE.headline) + 6;
    drawLines(context, award.words, FONTS.words, INK, TEXT_X, at, LINE.words);
  }

  context.font = FONTS.brand;
  context.fillStyle = TABLE;
  context.textAlign = 'right';
  context.textBaseline = 'alphabetic';
  context.fillText('Boardmania', WIDTH - MARGIN, laid.height - 44);
  return canvas;
}

/** The recap as a picture to share, made on the phone. Its name says nothing about the group. */
export async function recapPicture(card: RecapCard): Promise<File> {
  await Promise.all([FONTS.name(64), FONTS.headline, FONTS.when, FONTS.count, FONTS.title, FONTS.words].map(font => document.fonts.load(font)));
  const canvas = drawRecap(card);
  const blob = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('The recap couldn’t be drawn.');
  return new File([blob], 'boardmania-recap.png', { type: 'image/png' });
}
