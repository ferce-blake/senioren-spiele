import './style.css';
import { setupPwa } from './pwa';
import { faceSVG } from './facecards';
import { solve, canStack, apply, clone, key, type S, type Move } from './solver';

// ---------- Karten ----------
type Card = { id: number; up: boolean };
interface State {
  stock: Card[]; // oberste Karte = letztes Element
  waste: Card[];
  found: Card[][]; // Index = Farbe
  tab: Card[][];
}

const SUITS = ['♠', '♥', '♦', '♣'];
const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'B', 'D', 'K'];
const suitOf = (id: number) => Math.floor(id / 13);
const rankOf = (id: number) => (id % 13) + 1;
const isRed = (id: number) => suitOf(id) === 1 || suitOf(id) === 2;

// ---------- Speichern ----------
const SAVE_KEY = 'solitaer-v1';
const encPile = (p: Card[]) => p.map((c) => String.fromCharCode(0xc0 + c.id + (c.up ? 52 : 0))).join('');
const decPile = (s: string): Card[] =>
  [...s].map((ch) => {
    const v = ch.charCodeAt(0) - 0xc0;
    return { id: v % 52, up: v >= 52 };
  });
const encode = (st: State) => [st.stock, st.waste, ...st.found, ...st.tab].map(encPile).join('|');
function decode(s: string): State {
  const p = s.split('|').map(decPile);
  return { stock: p[0], waste: p[1], found: p.slice(2, 6), tab: p.slice(6, 13) };
}

// ---------- Geben ----------
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function deal(seed: number): State {
  const r = rng(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = 51; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tab: Card[][] = [];
  let k = 0;
  for (let c = 0; c < 7; c++) {
    const col: Card[] = [];
    for (let i = 0; i <= c; i++) col.push({ id: deck[k++], up: i === c });
    tab.push(col);
  }
  const stock = deck.slice(k).map((id) => ({ id, up: false }));
  return { stock, waste: [], found: [[], [], [], []], tab };
}

function toS(st: State): S {
  return {
    cols: st.tab.map((c) => c.map((x) => x.id)),
    down: st.tab.map((c) => c.filter((x) => !x.up).length),
    found: st.found.map((f) => f.length),
    // In Zieh-Reihenfolge, damit der Löser nahe Karten bevorzugt
    talon: [...st.waste.slice(-1), ...st.stock.slice().reverse(), ...st.waste.slice(0, -1)].map((c) => c.id),
  };
}

// Nur Runden, die der Löser schafft
function solvableDeal(): State {
  for (let t = 0; t < 80; t++) {
    const st = deal((Math.random() * 2 ** 32) >>> 0);
    if (solve(toS(st), 25000).path) return st;
  }
  return deal((Math.random() * 2 ** 32) >>> 0);
}

// ---------- Spielzustand ----------
let st: State;
let hist: string[] = [];
let busy = false;

type Dest = { pile: 'found' | 'tab'; i: number };
interface Hint {
  card?: number; // Karte, die bewegt werden soll
  stock?: boolean; // Stapel antippen
  to?: Dest;
}
let hint: Hint | null = null;

function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ cur: encode(st), hist }));
  } catch {
    /* Speicher voll: egal */
  }
}

function load(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    st = decode(d.cur);
    hist = d.hist ?? [];
    return st.tab.length === 7;
  } catch {
    return false;
  }
}

function autoFlip() {
  for (const col of st.tab) if (col.length && !col[col.length - 1].up) col[col.length - 1].up = true;
}

function act(fn: () => void) {
  const before = encode(st);
  fn();
  autoFlip();
  hist.push(before);
  if (hist.length > 1000) hist.shift();
  hint = null;
  save();
  render();
}

type Loc = { pile: 'stock' | 'waste' | 'found' | 'tab'; i: number; idx: number };
function locate(id: number): Loc {
  let idx = st.stock.findIndex((c) => c.id === id);
  if (idx >= 0) return { pile: 'stock', i: 0, idx };
  idx = st.waste.findIndex((c) => c.id === id);
  if (idx >= 0) return { pile: 'waste', i: 0, idx };
  for (let i = 0; i < 4; i++) {
    idx = st.found[i].findIndex((c) => c.id === id);
    if (idx >= 0) return { pile: 'found', i, idx };
  }
  for (let i = 0; i < 7; i++) {
    idx = st.tab[i].findIndex((c) => c.id === id);
    if (idx >= 0) return { pile: 'tab', i, idx };
  }
  throw new Error('Karte fehlt');
}

const fitsFound = (id: number) => st.found[suitOf(id)].length === rankOf(id) - 1;

// Spalten, auf die die Karte passt; erst belegte, dann leere (nur König)
function tabTargets(id: number, fromCol: number, fromIdx: number): number[] {
  const full: number[] = [];
  const empty: number[] = [];
  for (let k = 1; k <= 7; k++) {
    const j = fromCol < 0 ? k - 1 : (fromCol + k) % 7;
    if (j === fromCol) continue;
    const col = st.tab[j];
    if (col.length === 0) {
      if (rankOf(id) === 13 && !(fromCol >= 0 && fromIdx === 0)) empty.push(j);
    } else {
      const top = col[col.length - 1];
      if (top.up && canStack(id, top.id)) full.push(j);
    }
  }
  return [...full, ...empty];
}

function moveCards(from: Loc, dest: Dest) {
  act(() => {
    let cards: Card[];
    if (from.pile === 'waste') cards = [st.waste.pop()!];
    else if (from.pile === 'found') cards = [st.found[from.i].pop()!];
    else cards = st.tab[from.i].splice(from.idx);
    (dest.pile === 'found' ? st.found[dest.i] : st.tab[dest.i]).push(...cards);
  });
  afterMove();
}

function drawStock() {
  if (st.stock.length) {
    act(() => {
      const c = st.stock.pop()!;
      c.up = true;
      st.waste.push(c);
    });
  } else if (st.waste.length) {
    act(() => {
      st.stock = st.waste.reverse().map((c) => ({ id: c.id, up: false }));
      st.waste = [];
    });
  }
}

function onTapCard(id: number) {
  if (busy) return;
  const L = locate(id);
  if (L.pile === 'stock') return drawStock();

  // Nach einem Tipp: genau den gezeigten Zug ausführen
  if (hint && hint.card === id && hint.to) return moveCards(L, hint.to);

  if (L.pile === 'waste') {
    if (L.idx !== st.waste.length - 1) return;
    if (fitsFound(id)) return moveCards(L, { pile: 'found', i: suitOf(id) });
    const t = tabTargets(id, -1, -1);
    if (t.length) return moveCards(L, { pile: 'tab', i: t[0] });
    return shake(id);
  }
  if (L.pile === 'found') {
    if (L.idx !== st.found[L.i].length - 1) return;
    const t = tabTargets(id, -1, -1);
    if (t.length) return moveCards(L, { pile: 'tab', i: t[0] });
    return shake(id);
  }
  // Spalte
  const col = st.tab[L.i];
  if (!col[L.idx].up) return shake(id);
  if (L.idx === col.length - 1 && fitsFound(id)) return moveCards(L, { pile: 'found', i: suitOf(id) });
  const t = tabTargets(id, L.i, L.idx);
  if (t.length) return moveCards(L, { pile: 'tab', i: t[0] });
  shake(id);
}

function undo() {
  if (busy || !hist.length) return;
  st = decode(hist.pop()!);
  hint = null;
  save();
  render();
}

// ---------- Ende und automatisches Ablegen ----------
const won = () => st.found.every((f) => f.length === 13);
const allOpen = () => !st.stock.length && !st.waste.length && st.tab.every((c) => c.every((x) => x.up));

function afterMove() {
  if (won()) return showWin();
  if (allOpen()) autoFinish();
}

function autoFinish() {
  busy = true;
  const step = () => {
    for (let i = 0; i < 7; i++) {
      const col = st.tab[i];
      if (col.length && fitsFound(col[col.length - 1].id)) {
        const id = col[col.length - 1].id;
        act(() => st.found[suitOf(id)].push(st.tab[i].pop()!));
        if (won()) {
          busy = false;
          setTimeout(showWin, 350);
        } else setTimeout(step, 140);
        return;
      }
    }
    busy = false;
  };
  setTimeout(step, 250);
}

function showWin() {
  dialog('Gewonnen! 🎉<br>Sehr schön gespielt.', [{ label: 'Noch ein Spiel', fn: newGame }]);
}

// ---------- Tipp ----------
function heuristicHint(): Hint | null {
  for (let i = 0; i < 7; i++) {
    const col = st.tab[i];
    if (col.length && fitsFound(col[col.length - 1].id)) {
      const id = col[col.length - 1].id;
      return { card: id, to: { pile: 'found', i: suitOf(id) } };
    }
  }
  const w = st.waste[st.waste.length - 1];
  if (w && fitsFound(w.id)) return { card: w.id, to: { pile: 'found', i: suitOf(w.id) } };
  for (let i = 0; i < 7; i++) {
    const col = st.tab[i];
    const first = col.findIndex((c) => c.up);
    if (first > 0) {
      const t = tabTargets(col[first].id, i, first);
      if (t.length) return { card: col[first].id, to: { pile: 'tab', i: t[0] } };
    }
  }
  if (w) {
    const t = tabTargets(w.id, -1, -1);
    if (t.length) return { card: w.id, to: { pile: 'tab', i: t[0] } };
  }
  if (st.stock.length || st.waste.length) return { stock: true };
  return null;
}

function hintFromMove(m: Move): Hint {
  const w = st.waste[st.waste.length - 1];
  switch (m.k) {
    case 'tf': {
      const id = st.tab[m.from][st.tab[m.from].length - 1].id;
      return { card: id, to: { pile: 'found', i: suitOf(id) } };
    }
    case 'xf':
      return w && w.id === m.card ? { card: m.card, to: { pile: 'found', i: suitOf(m.card) } } : { stock: true };
    case 'xt':
      return w && w.id === m.card ? { card: m.card, to: { pile: 'tab', i: m.to } } : { stock: true };
    case 'tt':
      return { card: st.tab[m.from][m.idx].id, to: { pile: 'tab', i: m.to } };
  }
}

// Gefundener Lösungsweg wird gemerkt, damit aufeinanderfolgende Tipps zusammenpassen.
// planKeys[i] = Stellung vor Zug i (Stapel/Ablage zählen nicht mit, Ziehen ändert sie also nicht).
let plan: Move[] = [];
let planKeys: string[] = [];

function showHint() {
  if (busy) return;
  const s = toS(st);
  const k = key(s);
  const at = planKeys.indexOf(k);
  if (at >= 0 && at < plan.length) {
    plan = plan.slice(at);
    planKeys = planKeys.slice(at);
    hint = hintFromMove(plan[0]);
    return render();
  }
  const res = solve(s, 40000);
  plan = res.path ?? [];
  planKeys = [];
  const sim = clone(s);
  for (const m of plan) {
    planKeys.push(key(sim));
    apply(sim, m);
  }
  if (res.path && res.path.length) hint = hintFromMove(res.path[0]);
  else if (res.path) hint = heuristicHint();
  else if (!res.aborted) {
    hint = null;
    render();
    return dialog('So geht es leider nicht mehr weiter.<br>Tippen Sie ein paar Mal auf <b>Zurück</b>.', [{ label: 'OK' }]);
  } else hint = heuristicHint();

  if (!hint) return dialog('Kein Zug gefunden.<br>Tippen Sie auf <b>Zurück</b>.', [{ label: 'OK' }]);
  render();
}

// ---------- Neues Spiel ----------
function newGame() {
  busy = true;
  dialog('Karten werden gemischt …', []);
  setTimeout(() => {
    st = solvableDeal();
    hist = [];
    hint = null;
    busy = false;
    closeDialog();
    save();
    render(true);
  }, 50);
}

function askNewGame() {
  if (busy) return;
  if (!hist.length || won()) return newGame();
  dialog('Neues Spiel anfangen?<br>Das jetzige Spiel endet dann.', [
    { label: 'Ja, neues Spiel', fn: newGame },
    { label: 'Nein, weiterspielen', sec: true },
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
      closeDialog();
      b.fn?.();
    };
    box.appendChild(el);
  }
  dlg.classList.add('show');
}
function closeDialog() {
  dlg.classList.remove('show');
}

// ---------- Darstellung ----------
const board = document.getElementById('board')!;
const cardEls: HTMLDivElement[] = [];
const lastPos: string[] = [];
const raiseTimers: number[] = [];

function mkSlot(cls: string, text = '') {
  const el = document.createElement('div');
  el.className = 'slot ' + cls;
  el.innerHTML = text;
  board.appendChild(el);
  return el;
}
const stockSlot = mkSlot('stock');
stockSlot.addEventListener('click', () => !busy && drawStock());
const wasteSlot = mkSlot('waste');
const foundSlots = SUITS.map((s, i) => mkSlot('found' + (i === 1 || i === 2 ? ' red' : ''), s));
const tabSlots = Array.from({ length: 7 }, () => mkSlot('tabslot'));

for (let id = 0; id < 52; id++) {
  const el = document.createElement('div');
  el.className = 'card' + (isRed(id) ? ' red' : '');
  const r = RANKS[rankOf(id)];
  // Bube, Dame, König bekommen ein Bild, alle anderen das große Farbzeichen
  const middle =
    rankOf(id) > 10
      ? `<div class="pic">${faceSVG(rankOf(id), suitOf(id))}</div>`
      : `<div class="mid">${SUITS[suitOf(id)]}</div>`;
  el.innerHTML =
    `<div class="face"><div class="corner"><span class="r${r === '10' ? ' ten' : ''}">${r}</span>` +
    `<span class="s">${SUITS[suitOf(id)]}</span></div>${middle}</div>` +
    `<div class="back"></div>`;
  el.addEventListener('click', () => onTapCard(id));
  el.addEventListener('animationend', () => el.classList.remove('shake'));
  board.appendChild(el);
  cardEls.push(el);
}

function shake(id: number) {
  const el = cardEls[id];
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
}

let geo = { cw: 0, ch: 0, g: 0, x0: 0, topY: 0, tabY: 0, H: 0, tcw: 0, tch: 0, tx0: 0, tgap: 0 };
function layout() {
  const W = board.clientWidth;
  const H = board.clientHeight;
  const g = Math.max(4, Math.round(W * 0.014));
  let cw = (W - 8 * g) / 7;
  let ch = cw * 1.4;
  if (ch > H * 0.3) {
    ch = H * 0.3;
    cw = ch / 1.4;
  }
  const x0 = (W - (cw * 7 + g * 6)) / 2;
  // Obere Reihe: nur 6 Plätze (4 Ablagen, aufgedeckte Karte, Stapel), daher
  // breitere Karten über die volle Breite; kleine Extra-Lücke vor der Ablage rechts
  const tgap = g * 1.5;
  let tcw = (cw * 7 + g * 6 - 5 * g - tgap) / 6;
  let tch = tcw * 1.4;
  if (tch > H * 0.3) {
    tch = H * 0.3;
    tcw = tch / 1.4;
  }
  const tx0 = (W - (tcw * 6 + g * 5 + tgap)) / 2;
  geo = { cw, ch, g, x0, topY: g, tabY: g + tch + g * 2.5, H, tcw, tch, tx0, tgap };
  board.style.setProperty('--cw', cw + 'px');
  board.style.setProperty('--ch', ch + 'px');
  board.style.setProperty('--tcw', tcw + 'px');
  board.style.setProperty('--tch', tch + 'px');
}
const colX = (i: number) => geo.x0 + i * (geo.cw + geo.g);
const topX = (i: number) => geo.tx0 + i * (geo.tcw + geo.g) + (i >= 4 ? geo.tgap : 0);

function place(el: HTMLElement, x: number, y: number) {
  el.style.transform = `translate(${x}px, ${y}px)`;
}

function render(instant = false) {
  const { ch, topY, tabY, H, g } = geo;
  // Oben: Ablagen für Ass bis König links, aufgedeckte Karte und Stapel rechts
  const STOCK = 5, WASTE = 4, FOUND0 = 0;
  place(stockSlot, topX(STOCK), topY);
  place(wasteSlot, topX(WASTE), topY);
  foundSlots.forEach((s, i) => place(s, topX(FOUND0 + i), topY));
  tabSlots.forEach((s, i) => place(s, colX(i), tabY));
  stockSlot.innerHTML = st.stock.length ? '' : st.waste.length ? '↻' : '';

  const pos: { x: number; y: number; z: number; up: boolean; big?: boolean }[] = [];
  st.stock.forEach((c, k) => (pos[c.id] = { x: topX(STOCK), y: topY, z: k, up: false, big: true }));
  st.waste.forEach((c, k) => (pos[c.id] = { x: topX(WASTE), y: topY, z: k, up: true, big: true }));
  st.found.forEach((f, i) => f.forEach((c, k) => (pos[c.id] = { x: topX(FOUND0 + i), y: topY, z: k, up: true, big: true })));

  const avail = H - tabY - g;
  const upOff = ch * 0.36;
  const downOff = ch * 0.16;
  st.tab.forEach((col, i) => {
    if (!col.length) return;
    let need = 0;
    for (let k = 0; k < col.length - 1; k++) need += col[k].up ? upOff : downOff;
    const f = need + ch > avail && need > 0 ? Math.max(0.2, (avail - ch) / need) : 1;
    let y = tabY;
    col.forEach((c, k) => {
      pos[c.id] = { x: colX(i), y, z: 10 + k, up: c.up };
      y += (c.up ? upOff : downOff) * f;
    });
  });

  for (let id = 0; id < 52; id++) {
    const el = cardEls[id];
    const p = pos[id];
    const key = `${Math.round(p.x)},${Math.round(p.y)}`;
    el.classList.toggle('up', p.up);
    el.classList.toggle('big', !!p.big);
    el.classList.toggle('notrans', instant);
    if (lastPos[id] !== key && !instant) {
      // bewegte Karten fliegen über den anderen
      el.style.zIndex = String(500 + p.z);
      clearTimeout(raiseTimers[id]);
      raiseTimers[id] = window.setTimeout(() => (el.style.zIndex = String(p.z)), 260);
    } else if (lastPos[id] !== key || instant) {
      el.style.zIndex = String(p.z);
    }
    lastPos[id] = key;
    place(el, p.x, p.y);
    el.classList.toggle('hint', !!hint && hint.card === id);
  }

  // Tipp-Ziel und Stapel hervorheben
  stockSlot.classList.toggle('hint', !!hint?.stock && !st.stock.length);
  const stockTop = st.stock[st.stock.length - 1];
  if (hint?.stock && stockTop) cardEls[stockTop.id].classList.add('hint');
  foundSlots.forEach((s, i) => s.classList.toggle('hint', hint?.to?.pile === 'found' && hint.to.i === i));
  tabSlots.forEach((s, i) => s.classList.toggle('hint', hint?.to?.pile === 'tab' && hint.to.i === i && !st.tab[i].length));
  if (hint?.to?.pile === 'tab') {
    const col = st.tab[hint.to.i];
    if (col.length) cardEls[col[col.length - 1].id].classList.add('hint');
  }
  if (hint?.to?.pile === 'found') {
    const f = st.found[hint.to.i];
    if (f.length) cardEls[f[f.length - 1].id].classList.add('hint');
  }

  (document.getElementById('btnUndo') as HTMLButtonElement).disabled = !hist.length;
}

document.getElementById('btnUndo')!.addEventListener('click', undo);
document.getElementById('btnHint')!.addEventListener('click', showHint);
document.getElementById('btnNew')!.addEventListener('click', askNewGame);

new ResizeObserver(() => {
  if (!st) return;
  layout();
  render(true);
}).observe(board);

if (import.meta.env.DEV) {
  (window as any).__sol = { hint: () => hint, state: () => st, solve: () => solve(toS(st), 40000), newDeal: () => solvableDeal() };
}

layout();
if (load()) render(true);
else {
  st = deal(1);
  render(true);
  newGame();
}

setupPwa();
