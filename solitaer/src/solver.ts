// Löser für Klondike (1 Karte ziehen, beliebig oft durch den Stapel).
// Vereinfachung, die für diese Regel exakt stimmt: Jede Karte in Stapel und
// Ablage ist irgendwann erreichbar, die Reihenfolge spielt keine Rolle.

export interface S {
  cols: number[][]; // Karten-IDs pro Spalte, verdeckte zuerst
  down: number[]; // Anzahl verdeckter Karten pro Spalte
  found: number[]; // höchster Rang pro Farbe (0 = leer)
  talon: number[]; // Stapel + Ablage
}

export type Move =
  | { k: 'tf'; from: number }
  | { k: 'xf'; card: number }
  | { k: 'tt'; from: number; idx: number; to: number }
  | { k: 'xt'; card: number; to: number };

const suit = (c: number) => Math.floor(c / 13);
const rank = (c: number) => (c % 13) + 1;
const red = (c: number) => suit(c) === 1 || suit(c) === 2;
export const canStack = (c: number, onto: number) => red(c) !== red(onto) && rank(onto) === rank(c) + 1;

export const clone = (s: S): S => ({
  cols: s.cols.map((c) => c.slice()),
  down: s.down.slice(),
  found: s.found.slice(),
  talon: s.talon.slice(),
});

function flip(s: S, i: number) {
  if (s.down[i] > 0 && s.cols[i].length === s.down[i]) s.down[i]--;
}

export function apply(s: S, m: Move) {
  switch (m.k) {
    case 'tf': {
      const c = s.cols[m.from].pop()!;
      s.found[suit(c)]++;
      flip(s, m.from);
      break;
    }
    case 'xf':
      s.talon.splice(s.talon.indexOf(m.card), 1);
      s.found[suit(m.card)]++;
      break;
    case 'tt': {
      const run = s.cols[m.from].splice(m.idx);
      s.cols[m.to].push(...run);
      flip(s, m.from);
      break;
    }
    case 'xt':
      s.talon.splice(s.talon.indexOf(m.card), 1);
      s.cols[m.to].push(m.card);
      break;
  }
}

const fits = (s: S, c: number) => rank(c) === s.found[suit(c)] + 1;

// Eine Karte auf die Ablage zu legen schadet nie, wenn die Karten der anderen
// Farbe, die darauf passen könnten, schon abgelegt sind.
function safe(s: S, c: number) {
  if (!fits(s, c)) return false;
  const r = rank(c);
  if (r <= 2) return true;
  const opp = red(c) ? [0, 3] : [1, 2];
  return s.found[opp[0]] >= r - 1 && s.found[opp[1]] >= r - 1;
}

function applySafe(s: S, path: Move[]) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < 7; i++) {
      const col = s.cols[i];
      if (col.length > s.down[i] && safe(s, col[col.length - 1])) {
        const m: Move = { k: 'tf', from: i };
        apply(s, m);
        path.push(m);
        changed = true;
      }
    }
    for (const c of s.talon) {
      if (safe(s, c)) {
        const m: Move = { k: 'xf', card: c };
        apply(s, m);
        path.push(m);
        changed = true;
        break;
      }
    }
  }
}

function moves(s: S): Move[] {
  const found: Move[] = [];
  const flips: Move[] = [];
  const fromTalon: Move[] = [];
  const other: Move[] = [];
  for (let i = 0; i < 7; i++) {
    const col = s.cols[i];
    if (col.length > s.down[i] && fits(s, col[col.length - 1])) found.push({ k: 'tf', from: i });
  }
  for (const c of s.talon) if (fits(s, c)) found.push({ k: 'xf', card: c });

  const firstEmpty = s.cols.findIndex((c) => c.length === 0);
  for (let i = 0; i < 7; i++) {
    const col = s.cols[i];
    const d = s.down[i];
    if (col.length === d) continue;
    for (let idx = d; idx < col.length; idx++) {
      const c = col[idx];
      const whole = idx === d;
      // Teilstapel nur verschieben, wenn die freiwerdende Karte auf die Ablage kann
      if (!whole && !fits(s, col[idx - 1])) continue;
      for (let j = 0; j < 7; j++) {
        if (j === i) continue;
        const cj = s.cols[j];
        if (cj.length === 0) {
          if (j !== firstEmpty || rank(c) !== 13 || idx === 0) continue;
        } else if (!canStack(c, cj[cj.length - 1])) continue;
        const m: Move = { k: 'tt', from: i, idx, to: j };
        (whole && d > 0 ? flips : other).push(m);
      }
    }
  }
  for (const c of s.talon) {
    for (let j = 0; j < 7; j++) {
      const cj = s.cols[j];
      if (cj.length === 0) {
        if (j !== firstEmpty || rank(c) !== 13) continue;
      } else if (!canStack(c, cj[cj.length - 1])) continue;
      fromTalon.push({ k: 'xt', card: c, to: j });
    }
  }
  return [...found, ...flips, ...fromTalon, ...other];
}

// Stapel+Ablage ergeben sich aus dem Rest, daher reichen Ablagen und Spalten.
export function key(s: S) {
  const cols = s.cols.map((c, i) => s.down[i] + ':' + c.join(',')).sort();
  return s.found.join(',') + '#' + cols.join('|');
}

export interface Result {
  path: Move[] | null;
  aborted: boolean; // Suche wegen Zeitlimit abgebrochen (dann ist "null" unsicher)
}

export function solve(s0: S, limit = 30000): Result {
  const seen = new Set<string>();
  const path: Move[] = [];
  let nodes = 0;
  let aborted = false;
  const done = (s: S) => s.talon.length === 0 && s.down.every((d) => d === 0);

  function dfs(s: S): boolean {
    if (++nodes > limit) {
      aborted = true;
      return false;
    }
    const len = path.length;
    applySafe(s, path);
    if (done(s)) return true;
    const k = key(s);
    if (seen.has(k)) {
      path.length = len;
      return false;
    }
    seen.add(k);
    for (const m of moves(s)) {
      const s2 = clone(s);
      apply(s2, m);
      path.push(m);
      if (dfs(s2)) return true;
      path.pop();
      if (aborted) break;
    }
    path.length = len;
    return false;
  }

  const ok = dfs(clone(s0));
  return { path: ok ? path : null, aborted };
}
