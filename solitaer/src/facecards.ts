// Bilder für Bube (11), Dame (12) und König (13) im Stil klassischer Hofkarten.
// Unterscheidung: Rang an Kopfbedeckung und Beigabe (König: Krone, Bart, Schwert;
// Dame: Diadem, lange Haare, Blume; Bube: Barett mit Feder, Stab),
// Farbe am Gewand und am Farbzeichen oben links. Gezeigt wird wie bei
// echten Hofkarten Kopf und Oberkörper; der Rahmen kommt aus dem CSS.

const SUITS = ['♠', '♥', '♦', '♣'];
const SUIT_INK = ['#1a1a1a', '#d40000', '#d40000', '#1a1a1a'];
// Gewand und Besatz je Farbe
const ROBE = ['#2b4c9a', '#c62828', '#e08a12', '#2e7d32'];
const TRIM = ['#f2c230', '#f2c230', '#b71c1c', '#f2c230'];

const SKIN = '#f6d3ad';
const GOLD = '#f2c230';
const GOLD_EDGE = '#9a7412';

export function faceSVG(rank: number, suit: number): string {
  const robe = ROBE[suit];
  const trim = TRIM[suit];
  const ink = SUIT_INK[suit];

  const pip = `<text x="17" y="27" font-size="22" text-anchor="middle" fill="${ink}" font-family="Arial, sans-serif">${SUITS[suit]}</text>`;

  // Oberkörper mit Gewand, Mittelband und Kragen
  const body =
    `<path d="M10 127 L10 106 Q14 83 50 79 Q86 83 90 106 L90 127 Z" fill="${robe}" stroke="#222" stroke-width="1.5"/>` +
    `<rect x="44" y="82" width="12" height="45" fill="${trim}" stroke="#222" stroke-width="1"/>` +
    `<circle cx="50" cy="96" r="2.5" fill="#222"/><circle cx="50" cy="108" r="2.5" fill="#222"/>` +
    `<path d="M31 83 Q50 100 69 83 L65 78 Q50 90 35 78 Z" fill="#fff" stroke="#222" stroke-width="1.2"/>` +
    `<rect x="44" y="68" width="12" height="12" fill="${SKIN}"/>`;

  const face =
    `<ellipse cx="50" cy="56" rx="16" ry="18" fill="${SKIN}" stroke="#a0704a" stroke-width="1.2"/>` +
    `<circle cx="43.5" cy="54" r="2.1" fill="#222"/><circle cx="56.5" cy="54" r="2.1" fill="#222"/>` +
    `<path d="M40 49 Q43.5 47 47 49 M53 49 Q56.5 47 60 49" stroke="#5a3a1a" stroke-width="1.4" fill="none"/>` +
    `<circle cx="41" cy="61" r="2.6" fill="#f3a0a0" opacity=".7"/><circle cx="59" cy="61" r="2.6" fill="#f3a0a0" opacity=".7"/>`;

  let back = ''; // hinter dem Kopf (Haare)
  let front = ''; // vor dem Kopf (Bart, Krone, Mund)
  let item = ''; // Beigabe

  if (rank === 13) {
    // König: weißer Bart, große Krone, Schwert
    front =
      `<path d="M34 59 Q35 84 50 88 Q65 84 66 59 Q61 71 50 71 Q39 71 34 59 Z" fill="#f4f4f4" stroke="#8a8a8a" stroke-width="1.2"/>` +
      `<path d="M42 66 Q50 62 58 66 Q50 69 42 66 Z" fill="#e0e0e0" stroke="#8a8a8a" stroke-width="1"/>` +
      `<path d="M30 42 L30 22 L38 31 L44 15 L50 28 L56 15 L62 31 L70 22 L70 42 Z" fill="${GOLD}" stroke="${GOLD_EDGE}" stroke-width="1.5"/>` +
      `<rect x="30" y="38" width="40" height="6" fill="${GOLD}" stroke="${GOLD_EDGE}" stroke-width="1.2"/>` +
      `<circle cx="40" cy="35" r="2.6" fill="#c62828"/><circle cx="50" cy="34" r="2.8" fill="#2b4c9a"/><circle cx="60" cy="35" r="2.6" fill="#c62828"/>`;
    item =
      `<rect x="81" y="18" width="5" height="70" fill="#d5dbe0" stroke="#555" stroke-width="1"/>` +
      `<path d="M81 18 L83.5 10 L86 18 Z" fill="#d5dbe0" stroke="#555" stroke-width="1"/>` +
      `<rect x="74" y="87" width="19" height="5" rx="2" fill="${GOLD}" stroke="${GOLD_EDGE}" stroke-width="1"/>` +
      `<rect x="81" y="92" width="5" height="14" fill="#6b3e1a"/>`;
  } else if (rank === 12) {
    // Dame: lange Haare, Diadem mit Perlen, roter Mund, Blume
    back = `<path d="M31 52 Q29 84 37 90 L63 90 Q71 84 69 52 Q67 34 50 34 Q33 34 31 52 Z" fill="#8a5426" stroke="#4a2a10" stroke-width="1.2"/>`;
    front =
      `<path d="M45 65 Q50 69 55 65 Q50 66.5 45 65 Z" fill="#d32f2f" stroke="#d32f2f" stroke-width="1.6"/>` +
      `<path d="M35 42 L37 31 L43 37 L50 27 L57 37 L63 31 L65 42 Z" fill="${GOLD}" stroke="${GOLD_EDGE}" stroke-width="1.4"/>` +
      `<circle cx="37" cy="30" r="2.4" fill="#fff" stroke="#999" stroke-width=".8"/><circle cx="50" cy="26" r="2.6" fill="#fff" stroke="#999" stroke-width=".8"/><circle cx="63" cy="30" r="2.4" fill="#fff" stroke="#999" stroke-width=".8"/>`;
    item =
      `<path d="M22 118 Q20 104 24 92" stroke="#2e7d32" stroke-width="3" fill="none"/>` +
      `<path d="M23 108 Q15 104 14 98 Q21 99 23 106 Z" fill="#43a047"/>` +
      `<g transform="translate(24 86)">` +
      [0, 72, 144, 216, 288]
        .map((a) => `<circle cx="${(Math.cos((a * Math.PI) / 180) * 6).toFixed(1)}" cy="${(Math.sin((a * Math.PI) / 180) * 6).toFixed(1)}" r="4.6" fill="#e91e63" stroke="#880e4f" stroke-width=".8"/>`)
        .join('') +
      `<circle r="3.4" fill="#ffd54f" stroke="#c49000" stroke-width=".8"/></g>`;
  } else {
    // Bube: kurze Haare, Barett mit Feder, Stab mit Spitze
    back = `<path d="M33 54 Q32 40 50 37 Q68 40 67 54 Q66 47 50 45 Q34 47 33 54 Z" fill="#6b3e1a"/>`;
    front =
      `<path d="M45 66 Q50 69 55 66" stroke="#7a3b2a" stroke-width="1.6" fill="none"/>` +
      `<path d="M64 38 Q60 22 40 12 Q52 24 56 37 Z" fill="#fff" stroke="#888" stroke-width="1.2"/>` +
      `<path d="M28 42 Q30 28 50 27 Q70 28 72 42 Q50 47 28 42 Z" fill="${robe}" stroke="#222" stroke-width="1.5"/>` +
      `<rect x="30" y="39" width="40" height="5" rx="2" fill="${trim}" stroke="#222" stroke-width="1"/>`;
    item =
      `<rect x="82" y="22" width="4" height="102" fill="#8d5a2b" stroke="#4a2a10" stroke-width="1"/>` +
      `<path d="M84 6 L90 22 L78 22 Z" fill="#d5dbe0" stroke="#555" stroke-width="1"/>` +
      `<path d="M86 24 Q95 28 86 34 Z" fill="#d5dbe0" stroke="#555" stroke-width="1"/>`;
  }

  return (
    `<svg viewBox="4 4 92 96" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMin slice">` +
    pip + body + back + face + front + item +
    `</svg>`
  );
}
