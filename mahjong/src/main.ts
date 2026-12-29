import './style.css';
import { setupPwa } from './pwa';

// ---------- Layouts ----------
// Koordinaten in halben Steinbreiten; ein Stein belegt x..x+2, y..y+2.
// Hügel-Aufbau: Die Spalten sind um halbe Steine gegeneinander versetzt,
// jede höhere Ebene liegt mittig über den Fugen der Ebene darunter, ganz
// oben liegt ein Paar nebeneinander.
type P = { x: number; y: number; z: number };
type Col = [x: number, y: number, count: number];
function layer(z: number, cols: Col[]): P[] {
  const r: P[] = [];
  for (const [x, y, n] of cols) for (let k = 0; k < n; k++) r.push({ x, y: y + k * 2, z });
  return r;
}

const LAYOUTS: { name: string; pos: P[] }[] = [
  {
    name: 'Klein', // 36
    pos: [
      ...layer(0, [[0, 4, 3], [2, 3, 4], [4, 2, 5], [6, 2, 5], [8, 3, 4], [10, 4, 3]]),
      ...layer(1, [[3, 4, 3], [5, 3, 4], [7, 4, 3]]),
      ...layer(2, [[4, 6, 1], [6, 6, 1]]),
    ],
  },
  {
    name: 'Mittel', // 50
    pos: [
      ...layer(0, [[0, 3, 4], [2, 2, 5], [4, 1, 6], [6, 1, 6], [8, 2, 5], [10, 3, 4]]),
      ...layer(1, [[1, 6, 1], [3, 4, 3], [5, 3, 4], [7, 4, 3], [9, 6, 1]]),
      ...layer(2, [[3, 5, 2], [5, 5, 2], [7, 5, 2]]),
      ...layer(3, [[4, 6, 1], [6, 6, 1]]),
    ],
  },
  {
    name: 'Groß', // 68
    pos: [
      ...layer(0, [[0, 4, 4], [2, 2, 6], [4, 1, 7], [6, 1, 7], [8, 2, 6], [10, 4, 4]]),
      ...layer(1, [[1, 5, 3], [3, 3, 5], [5, 2, 6], [7, 3, 5], [9, 5, 3]]),
      ...layer(2, [[3, 5, 3], [5, 4, 4], [7, 5, 3]]),
      ...layer(3, [[4, 7, 1], [6, 7, 1]]),
    ],
  },
];

// Gut unterscheidbare Bilder (Form und Farbe verschieden)
const FACES = ['🍎', '🍋', '🍇', '🥕', '🌲', '🐟', '🌻', '⭐', '🌈', '🐘', '🐞', '🍄', '🏠', '🔑', '☂️', '🐥', '🌸'];

// ---------- Zustand ----------
const SAVE_KEY = 'mahjong-v1';
let layout = 0;
let POS: P[] = LAYOUTS[0].pos;
let faces: number[] = []; // -1 = abgeräumt
let hist: string[] = [];
let sel = -1;
let hintPair: number[] = [];
let busy = false;

const encFaces = (f: number[]) => f.map((v) => String.fromCharCode(66 + v)).join('');
const decFaces = (s: string) => [...s].map((c) => c.charCodeAt(0) - 66);

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ layout, faces: encFaces(faces), hist }));
  } catch {
    /* egal */
  }
}

function load(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    layout = d.layout;
    POS = LAYOUTS[layout].pos;
    faces = decFaces(d.faces);
    hist = d.hist ?? [];
    return faces.length === POS.length;
  } catch {
    return false;
  }
}

// ---------- Regeln ----------
// Frei = nichts liegt darauf und links oder rechts ist frei
function isFreeIn(i: number, alive: (j: number) => boolean): boolean {
  const p = POS[i];
  let left = false;
  let right = false;
  for (let j = 0; j < POS.length; j++) {
    if (j === i || !alive(j)) continue;
    const q = POS[j];
    const overlapY = Math.abs(q.y - p.y) < 2;
    if (q.z > p.z && overlapY && Math.abs(q.x - p.x) < 2) return false;
    if (q.z === p.z && overlapY) {
      if (q.x - p.x === -2) left = true;
      else if (q.x - p.x === 2) right = true;
    }
  }
  return !(left && right);
}
const isFree = (i: number) => faces[i] >= 0 && isFreeIn(i, (j) => faces[j] >= 0);

function freePairsOf(f: number[]): number[][] {
  const free = f.map((_, i) => i).filter((i) => f[i] >= 0 && isFreeIn(i, (j) => f[j] >= 0));
  const res: number[][] = [];
  for (let a = 0; a < free.length; a++)
    for (let b = a + 1; b < free.length; b++) if (f[free[a]] === f[free[b]]) res.push([free[a], free[b]]);
  return res;
}
const freePairs = () => freePairsOf(faces);

// Sucht ein Paar, nach dem das Spiel sicher noch aufgeht (Tiefensuche mit Limit).
// null = keins gefunden; undefined = Suche zu groß, Ergebnis unklar.
function safePair(): number[] | null | undefined {
  const seen = new Set<string>();
  let nodes = 0;
  let aborted = false;
  const solvable = (f: number[]): boolean => {
    if (f.every((v) => v < 0)) return true;
    if (++nodes > 20000) {
      aborted = true;
      return false;
    }
    const k = f.map((v) => (v < 0 ? '0' : '1')).join('');
    if (seen.has(k)) return false;
    seen.add(k);
    for (const [a, b] of freePairsOf(f)) {
      const g = f.slice();
      g[a] = g[b] = -1;
      if (solvable(g)) return true;
      if (aborted) return false;
    }
    return false;
  };
  for (const [a, b] of shuffle(freePairs())) {
    const g = faces.slice();
    g[a] = g[b] = -1;
    if (solvable(g)) return [a, b];
    if (aborted) return undefined;
  }
  return null;
}

// Verteilt die Bilder so, dass das Spiel sicher lösbar ist: Es wird ein
// Spielverlauf simuliert, bei dem immer zwei freie Steine dasselbe Bild bekommen.
function assignFaces(idx: number[], faceList: number[]): Map<number, number> | null {
  const count = new Map<number, number>();
  for (const f of faceList) count.set(f, (count.get(f) ?? 0) + 1);
  const pairsBase: number[] = [];
  for (const [f, n] of count) for (let k = 0; k < n / 2; k++) pairsBase.push(f);

  for (let attempt = 0; attempt < 300; attempt++) {
    const pairs = shuffle(pairsBase.slice());
    const alive = new Set(idx);
    const res = new Map<number, number>();
    let ok = true;
    while (alive.size) {
      const fr = [...alive].filter((i) => isFreeIn(i, (j) => alive.has(j)));
      if (fr.length < 2) {
        ok = false;
        break;
      }
      const a = fr.splice(Math.floor(Math.random() * fr.length), 1)[0];
      const b = fr[Math.floor(Math.random() * fr.length)];
      const f = pairs.pop()!;
      res.set(a, f);
      res.set(b, f);
      alive.delete(a);
      alive.delete(b);
    }
    if (ok) return res;
  }
  return null;
}

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Aktionen ----------
function act(fn: () => void) {
  hist.push(encFaces(faces));
  if (hist.length > 500) hist.shift();
  fn();
  sel = -1;
  hintPair = [];
  save();
  render();
}

function onTap(i: number) {
  if (busy || faces[i] < 0) return;
  hintPair = [];
  if (!isFree(i)) {
    shake(i);
    return render();
  }
  if (sel === i) {
    sel = -1;
    return render();
  }
  if (sel >= 0 && faces[sel] === faces[i]) {
    const a = sel;
    act(() => {
      faces[a] = -1;
      faces[i] = -1;
    });
    return checkEnd();
  }
  sel = i;
  render();
}

function undo() {
  if (busy || !hist.length) return;
  faces = decFaces(hist.pop()!);
  sel = -1;
  hintPair = [];
  save();
  render();
}

// Mischt die restlichen Steine lösbar neu. Geht das nicht (z. B. die letzten
// Steine liegen übereinander), werden so lange Züge zurückgenommen, bis es geht.
function reshuffle() {
  for (;;) {
    const idx = faces.map((_, i) => i).filter((i) => faces[i] >= 0);
    const res = assignFaces(idx, idx.map((i) => faces[i]));
    if (res) return act(() => idx.forEach((i) => (faces[i] = res.get(i)!)));
    if (!hist.length) return;
    faces = decFaces(hist.pop()!);
  }
}

function checkEnd() {
  const left = faces.filter((f) => f >= 0).length;
  if (left === 0) return setTimeout(() => askNewGame(true), 400);
  if (!freePairs().length) {
    setTimeout(
      () =>
        dialog('Es gibt keine passenden Paare mehr.', [
          { label: 'Steine neu mischen', fn: reshuffle },
          { label: 'Einen Zug zurück', sec: true, fn: undo },
        ]),
      400,
    );
  }
}

function showHint() {
  if (busy) return;
  const pairs = freePairs();
  if (!pairs.length) return checkEnd();
  const safe = safePair();
  if (safe === null) {
    // Jedes Paar führt in eine Sackgasse: lieber gleich neu mischen
    return dialog('So geht es nicht mehr ganz auf.<br>Die Steine werden neu gemischt.', [{ label: 'OK, mischen', fn: reshuffle }]);
  }
  hintPair = safe ?? pairs[Math.floor(Math.random() * pairs.length)];
  sel = -1;
  render();
}

function newGame(l: number) {
  layout = l;
  POS = LAYOUTS[l].pos;
  const n = POS.length;
  // Jedes Bild kommt meist viermal vor, bei ungerader Paarzahl einige nur zweimal
  const chosen = shuffle(FACES.map((_, i) => i)).slice(0, Math.ceil(n / 4));
  const list: number[] = [];
  for (let k = 0; k < n / 2; k++) list.push(chosen[k % chosen.length], chosen[k % chosen.length]);
  const res = assignFaces(
    POS.map((_, i) => i),
    list,
  )!;
  faces = POS.map((_, i) => res.get(i)!);
  hist = [];
  sel = -1;
  hintPair = [];
  save();
  buildTiles();
  render();
}

function askNewGame(won = false) {
  if (busy) return;
  const running = hist.length > 0 && faces.some((f) => f >= 0);
  const text = won
    ? 'Geschafft! 🎉<br>Alle Steine sind weg.<br><br>Noch ein Spiel?'
    : running
      ? 'Neues Spiel anfangen?<br>Das jetzige Spiel endet dann.'
      : 'Neues Spiel – wie groß?';
  dialog(text, [
    ...LAYOUTS.map((L, i) => ({ label: `${L.name} (${L.pos.length} Steine)`, fn: () => newGame(i) })),
    ...(won ? [] : [{ label: 'Abbrechen', sec: true }]),
  ]);
}

// ---------- Dialog ----------
const dlg = document.getElementById('dlg')!;
const box = dlg.querySelector('.box') as HTMLDivElement;
function dialog(html: string, buttons: { label: string; sec?: boolean; fn?: () => void }[]) {
  box.innerHTML = `<p>${html}</p>`;
  for (const b of buttons) {
    const el = document.createElement('button');
    el.textContent = b.label;
    if (b.sec) el.className = 'sec';
    el.onclick = () => {
      dlg.classList.remove('show');
      b.fn?.();
    };
    box.appendChild(el);
  }
  dlg.classList.add('show');
}

// ---------- Darstellung ----------
const board = document.getElementById('board')!;
const info = document.getElementById('info')!;
let tiles: HTMLDivElement[] = [];
let shown: number[] = [];

function buildTiles() {
  tiles.forEach((t) => t.remove());
  tiles = POS.map((_, i) => {
    const el = document.createElement('div');
    el.className = 'tile';
    el.innerHTML = '<span></span>';
    el.addEventListener('click', () => onTap(i));
    el.addEventListener('animationend', () => el.classList.remove('shake'));
    board.appendChild(el);
    return el;
  });
  shown = [];
  layoutTiles();
}

function layoutTiles() {
  const W = board.clientWidth;
  const H = board.clientHeight;
  // Alle Maße hängen linear an der Steinbreite: erst mit Breite 1 messen, dann skalieren.
  const H_RATIO = 1.25; // Steinhöhe / Steinbreite
  const LIFT_X = -0.05; // Versatz je Ebene (nach links oben, in Steinbreiten)
  const LIFT_Y = -0.13;
  const THICK = 0.11; // sichtbare Steindicke unten
  const at = (p: P, tw: number) => ({
    x: (p.x / 2) * tw + p.z * LIFT_X * tw,
    y: (p.y / 2) * tw * H_RATIO + p.z * LIFT_Y * tw,
  });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of POS) {
    const q = at(p, 1);
    minX = Math.min(minX, q.x);
    minY = Math.min(minY, q.y);
    maxX = Math.max(maxX, q.x + 1);
    maxY = Math.max(maxY, q.y + H_RATIO + THICK);
  }
  const pad = 8;
  const tw = Math.min((W - 2 * pad) / (maxX - minX), (H - 2 * pad) / (maxY - minY), 120);
  board.style.setProperty('--tw', tw + 'px');
  board.style.setProperty('--th', tw * H_RATIO + 'px');
  board.style.setProperty('--d', Math.max(3, tw * THICK) + 'px');
  board.style.setProperty('--gap', Math.max(1.5, tw * 0.035) + 'px');
  const x0 = (W - (maxX - minX) * tw) / 2 - minX * tw;
  const y0 = (H - (maxY - minY) * tw) / 2 - minY * tw;
  POS.forEach((p, i) => {
    const el = tiles[i];
    const q = at(p, tw);
    el.style.left = x0 + q.x + 'px';
    el.style.top = y0 + q.y + 'px';
    el.style.zIndex = String(p.z * 1000 + p.y * 20 + p.x);
  });
}

function shake(i: number) {
  const el = tiles[i];
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

function render() {
  POS.forEach((_, i) => {
    const el = tiles[i];
    const f = faces[i];
    if (f >= 0 && shown[i] !== f) {
      (el.firstChild as HTMLElement).textContent = FACES[f];
      shown[i] = f;
    }
    el.classList.toggle('gone', f < 0);
    el.classList.toggle('blocked', f >= 0 && !isFree(i));
    el.classList.toggle('sel', sel === i);
    el.classList.toggle('hint', hintPair.includes(i));
  });
  const left = faces.filter((f) => f >= 0).length;
  info.textContent = left ? `Noch ${left} Steine` : '';
  (document.getElementById('btnUndo') as HTMLButtonElement).disabled = !hist.length;
}

document.getElementById('btnUndo')!.addEventListener('click', undo);
document.getElementById('btnHint')!.addEventListener('click', showHint);
document.getElementById('btnNew')!.addEventListener('click', () => askNewGame());
new ResizeObserver(() => tiles.length && layoutTiles()).observe(board);

if (import.meta.env.DEV) {
  (window as any).__mj = { faces: () => faces, freePairs, tap: onTap };
}

if (load()) {
  buildTiles();
  render();
} else newGame(0);

setupPwa();
