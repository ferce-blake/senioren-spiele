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
const TRAY_SIZE = 5;
let layout = 0;
let POS: P[] = LAYOUTS[0].pos;
let faces: number[] = []; // Bild auf dem Brett, -1 = nicht (mehr) auf dem Brett
type TrayItem = { pos: number; face: number };
let tray: TrayItem[] = []; // Sammelleiste oben
let hist: string[] = [];
let hint: number[] = []; // hervorgehobene Steine auf dem Brett
let hintSlot = -1; // hervorgehobener Platz in der Leiste
let busy = false;
let fast = false; // nur für automatische Tests (DEV)

const enc = (v: number) => String.fromCharCode(66 + v);
const dec = (c: string) => c.charCodeAt(0) - 66;
const encFaces = (f: number[]) => f.map(enc).join('');
const decFaces = (s: string) => [...s].map(dec);

// Ein Spielstand: Brett|Leiste. Alte Stände ohne "|" haben eine leere Leiste.
function snap(): string {
  return encFaces(faces) + '|' + tray.map((t) => enc(t.pos) + enc(t.face)).join('');
}
function unsnap(s: string): { faces: number[]; tray: TrayItem[] } {
  const [f, t = ''] = s.split('|');
  const tr: TrayItem[] = [];
  for (let k = 0; k + 1 < t.length; k += 2) tr.push({ pos: dec(t[k]), face: dec(t[k + 1]) });
  return { faces: decFaces(f), tray: tr };
}

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ layout, faces: snap(), hist }));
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
    ({ faces, tray } = unsnap(d.faces));
    hist = d.hist ?? [];
    // Fertig gespielte Runde nicht wieder laden, sondern neu beginnen
    if (!tray.length && faces.every((f) => f < 0)) return false;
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
const freeOf = (f: number[]) => f.map((_, i) => i).filter((i) => f[i] >= 0 && isFreeIn(i, (j) => f[j] >= 0));
const isFree = (i: number) => faces[i] >= 0 && isFreeIn(i, (j) => faces[j] >= 0);

// Sucht den nächsten Stein, nach dem das Spiel sicher aufgeht (Tiefensuche mit Limit).
// Die Leiste darf dabei nie voll werden. null = keiner; undefined = Suche zu groß.
function safeTile(): number | null | undefined {
  const seen = new Set<string>();
  let nodes = 0;
  let aborted = false;

  const options = (f: number[], tr: number[]) => {
    const free = freeOf(f);
    const match: number[] = [];
    const pair: number[] = [];
    const other: number[] = [];
    for (const i of free) {
      if (tr.includes(f[i])) match.push(i);
      else if (tr.length >= TRAY_SIZE - 1) continue; // würde die Leiste füllen
      else if (free.some((j) => j !== i && f[j] === f[i])) pair.push(i);
      else other.push(i);
    }
    return [...match, ...pair, ...other];
  };
  const step = (f: number[], tr: number[], i: number) => {
    const g = f.slice();
    g[i] = -1;
    const t = tr.includes(f[i]) ? tr.filter((v) => v !== f[i]) : [...tr, f[i]].sort((a, b) => a - b);
    return [g, t] as const;
  };
  const solvable = (f: number[], tr: number[]): boolean => {
    if (!tr.length && f.every((v) => v < 0)) return true;
    if (++nodes > 20000) {
      aborted = true;
      return false;
    }
    const k = f.map((v) => (v < 0 ? '0' : '1')).join('') + tr.join(',');
    if (seen.has(k)) return false;
    seen.add(k);
    for (const i of options(f, tr)) {
      const [g, t] = step(f, tr, i);
      if (solvable(g, t)) return true;
      if (aborted) return false;
    }
    return false;
  };

  const tr0 = tray.map((t) => t.face).sort((a, b) => a - b);
  for (const i of options(faces, tr0)) {
    const [g, t] = step(faces, tr0, i);
    if (solvable(g, t)) return i;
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
const clearHint = () => {
  hint = [];
  hintSlot = -1;
};

function onTap(i: number) {
  if (busy || faces[i] < 0) return;
  clearHint();
  if (!isFree(i)) {
    shake(i);
    return render();
  }
  if (tray.length >= TRAY_SIZE) return trayFull();

  const from = tiles[i].getBoundingClientRect();
  const face = faces[i];
  hist.push(snap());
  if (hist.length > 500) hist.shift();
  // Neben ein gleiches Bild einsortieren, sonst hinten anhängen
  const same = tray.findIndex((t) => t.face === face);
  const at = same >= 0 ? same + 1 : tray.length;
  tray.splice(at, 0, { pos: i, face });
  faces[i] = -1;
  save();
  render();
  busy = true;
  flyToSlot(i, from, at, () => {
    if (same >= 0) {
      // Paar: kurz aufleuchten lassen, dann verschwinden
      slotEls[same].classList.add('pop');
      slotEls[at].classList.add('pop');
      setTimeout(() => {
        tray.splice(same, 2);
        save();
        render();
        busy = false;
        checkEnd();
      }, fast ? 0 : 280);
    } else {
      busy = false;
      checkEnd();
    }
  });
}

function undo() {
  if (busy || !hist.length) return;
  ({ faces, tray } = unsnap(hist.pop()!));
  clearHint();
  save();
  render();
}

// Legt die Steine aus der Leiste zurück aufs Brett und mischt alles lösbar neu.
// Geht das nicht (z. B. die letzten Steine liegen übereinander), werden so lange
// Züge zurückgenommen, bis es geht.
function reshuffle() {
  const before = snap();
  let back = hist.length;
  let cur = { faces: faces.slice(), tray: tray.slice() };
  for (;;) {
    const f = cur.faces.slice();
    for (const t of cur.tray) f[t.pos] = t.face;
    const idx = f.map((_, i) => i).filter((i) => f[i] >= 0);
    const res = assignFaces(idx, idx.map((i) => f[i]));
    if (res) {
      if (back === hist.length) hist.push(before);
      else hist.length = back;
      idx.forEach((i) => (f[i] = res.get(i)!));
      faces = f;
      tray = [];
      clearHint();
      save();
      render();
      return;
    }
    if (back === 0) return;
    back--;
    cur = unsnap(hist[back]);
  }
}

function trayFull() {
  dialog('Die Leiste ist voll.<br>Es passt kein Paar mehr zusammen.', [
    { label: 'Einen Stein zurück', fn: undo },
    { label: 'Steine neu mischen', sec: true, fn: reshuffle },
  ]);
}

function checkEnd() {
  if (!tray.length && faces.every((f) => f < 0)) return setTimeout(() => askNewGame(true), 300);
  if (tray.length >= TRAY_SIZE) setTimeout(trayFull, 300);
}

function showHint() {
  if (busy) return;
  if (!tray.length && faces.every((f) => f < 0)) return askNewGame(true);
  if (tray.length >= TRAY_SIZE) return trayFull();
  const next = safeTile();
  if (next === null) {
    return dialog('So geht es nicht mehr ganz auf.<br>Die Steine werden neu gemischt.', [
      { label: 'OK, mischen', fn: reshuffle },
    ]);
  }
  clearHint();
  let i = next;
  if (i === undefined) {
    // Suche zu groß: einfache Wahl (erst passend zur Leiste, dann ein freies Paar)
    const free = freeOf(faces);
    i =
      free.find((j) => tray.some((t) => t.face === faces[j])) ??
      free.find((j) => free.some((k) => k !== j && faces[k] === faces[j])) ??
      free[0];
  }
  hint = [i];
  hintSlot = tray.findIndex((t) => t.face === faces[i]);
  if (hintSlot < 0) {
    // Partner auf dem Brett mit anzeigen, wenn er frei liegt
    const partner = freeOf(faces).find((j) => j !== i && faces[j] === faces[i]);
    if (partner !== undefined) hint.push(partner);
  }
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
  tray = [];
  hist = [];
  clearHint();
  save();
  buildTiles();
  render();
}

function askNewGame(won = false) {
  if (busy) return;
  const running = hist.length > 0 && (tray.length > 0 || faces.some((f) => f >= 0));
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
const trayEl = document.getElementById('tray')!;
let tiles: HTMLDivElement[] = [];
let shown: number[] = [];

const slotEls: HTMLDivElement[] = Array.from({ length: TRAY_SIZE }, () => {
  const el = document.createElement('div');
  el.className = 'slot';
  el.innerHTML = '<span></span>';
  trayEl.appendChild(el);
  return el;
});

function layoutTray() {
  const W = trayEl.clientWidth;
  const sw = Math.min((W - 16 - (TRAY_SIZE - 1) * 8) / TRAY_SIZE, 76);
  trayEl.style.setProperty('--sw', sw + 'px');
}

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

// Stein fliegt vom Brett in die Leiste
function flyToSlot(i: number, from: DOMRect, slot: number, done: () => void) {
  if (fast) return done();
  const target = slotEls[slot];
  const to = target.getBoundingClientRect();
  target.classList.add('incoming');
  const fly = document.createElement('div');
  fly.className = 'fly';
  fly.innerHTML = `<span>${FACES[shown[i]]}</span>`;
  Object.assign(fly.style, {
    left: from.left + 'px',
    top: from.top + 'px',
    width: from.width + 'px',
    height: from.height + 'px',
    fontSize: from.width * 0.62 + 'px',
  });
  document.body.appendChild(fly);
  const dx = to.left - from.left;
  const dy = to.top - from.top;
  const s = to.width / from.width;
  const anim = fly.animate(
    [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px, ${dy}px) scale(${s})` }],
    { duration: 300, easing: 'cubic-bezier(.3,.7,.4,1)', fill: 'forwards' },
  );
  let finished = false;
  const end = () => {
    if (finished) return;
    finished = true;
    fly.remove();
    target.classList.remove('incoming');
    done();
  };
  anim.onfinish = end;
  setTimeout(end, 450); // falls die Animation hängt (z. B. Tab im Hintergrund)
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
    el.classList.toggle('hint', hint.includes(i));
  });
  slotEls.forEach((el, k) => {
    const t = tray[k];
    (el.firstChild as HTMLElement).textContent = t ? FACES[t.face] : '';
    el.classList.toggle('full', !!t);
    el.classList.remove('pop');
    el.classList.toggle('hint', k === hintSlot);
  });
  trayEl.classList.toggle('warn', tray.length === TRAY_SIZE - 1);
  const left = faces.filter((f) => f >= 0).length + tray.length;
  info.textContent = left ? `Noch ${left} Steine` : '';
  (document.getElementById('btnUndo') as HTMLButtonElement).disabled = !hist.length;
}

document.getElementById('btnUndo')!.addEventListener('click', undo);
document.getElementById('btnHint')!.addEventListener('click', showHint);
document.getElementById('btnNew')!.addEventListener('click', () => askNewGame());
new ResizeObserver(() => tiles.length && layoutTiles()).observe(board);
new ResizeObserver(layoutTray).observe(trayEl);

if (import.meta.env.DEV) {
  (window as any).__mj = { faces: () => faces, tray: () => tray, free: () => freeOf(faces), tap: onTap, safeTile, setFast: (v: boolean) => (fast = v), busy: () => busy };
}

if (load()) {
  buildTiles();
  render();
} else newGame(0);

setupPwa();
