import { goalFrame } from './penalty-physics.js';

export function stadiumArt() {
  let seed = 3181;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
  const blades = Array.from({length: 950}, () => {
    const x = random() * 100, y = 43 + 57 * random(), scale = (y - 34) / 66;
    return `M${x.toFixed(2)} ${y.toFixed(2)}l${(.34 * scale).toFixed(2)} ${(-.23 * scale).toFixed(2)}`;
  }).join('');
  const crowd = Array.from({length: 440}, (_, i) => {
    const row = Math.floor(i / 88);
    return `<circle class="fan-${i % 2 ? 'red' : 'blue'} fan-row-${row}" cx="${(i % 88 * 1.15 + random()).toFixed(2)}" cy="${(20 + row * 4.4 + random() * 2).toFixed(2)}" r="${(.19 + random() * .24).toFixed(2)}"/>`;
  }).join('');
  const flashes = Array.from({length: 8}, () => `<circle class="penalty-flash" cx="${random() * 100}" cy="${22 + random() * 18}" r=".33" style="animation-delay:-${random() * 13}s"/>`).join('');
  const stripes = Array.from({length: 6}, (_, i) => {
    const y = 43 + i * i * 1.65, end = y + (3 + i * 1.5);
    return `<path d="M0 ${y}H100V${end}H0Z"/>`;
  }).join('');
  return `<svg class="penalty-art" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id="penalty-grass-shade" x2="0" y2="1">
      <stop stop-color="#193f37"/><stop offset="1" stop-color="#457751"/>
    </linearGradient></defs>
    <path d="M0 43H100V100H0Z" fill="url(#penalty-grass-shade)"/>
    <path d="M0 19H100V43H0Z" fill="#102336" opacity=".85"/>
    <path d="M0 25H100M0 34H100M0 42H100" stroke="#607c88" stroke-width=".6"/>
    <g class="penalty-crowd">${crowd}</g><g fill="#fff">${flashes}</g>
    <path d="M5 35h16v4H5z" fill="#306baf"/><path d="M79 35h16v4H79z" fill="#a74e58"/>
    <g fill="#142e2a" opacity=".23">${stripes}</g>
    <path d="${blades}" stroke="#d0ed9e" stroke-width=".12" opacity=".33"/>
    <path d="M24 56.4 9 80h82L76 56.4M24 56.4h52" fill="none" stroke="#e1ebc7" stroke-width=".55" stroke-dasharray="10 .17 7 .24"/>
    <ellipse cx="50" cy="86" rx=".7" ry=".35" fill="#e1ebc7"/>
    <path d="M24 56.4 29 61h42l5-4.6" fill="#102921" opacity=".7"/>
    <path d="M24 16 29 13h42l5 3v40.4L71 61H29l-5-4.6Z" fill="#122930" fill-opacity=".35" stroke="#a9bcc0" stroke-width=".45"/>
    <path class="penalty-mesh" fill="none" stroke="#e2f3ed" stroke-width=".13" opacity=".64"/>
    <path d="M24 56.4V16H76V56.4" stroke="#162e38" stroke-width="1.7" fill="none"/>
    <path d="M24 56.4V16H76V56.4" stroke="#edf6ec" stroke-width=".78" fill="none"/>
  </svg>`;
}

// A damped radial wave displaces the mesh locally in its projected plane.
export function netMesh(impact, elapsed = 0) {
  const {left, right, top, bottom} = goalFrame;
  function vertex(u, v) {
    const x = left + (right - left) * u;
    const y = top + (bottom - top) * v;
    const distance = impact ? Math.hypot(x - impact.x, y - impact.y) : 0;
    const wave = impact ? Math.sin(elapsed * 24 - distance * .44) * Math.exp(-elapsed * 5 - distance * .12) : 0;
    const pinned = 16 * u * (1 - u) * v * (1 - v);
    return [x + wave * pinned * 1.4, y + wave * pinned * 2.2].map(n => n.toFixed(2)).join(' ');
  }
  const lines = [];
  for (let i = 0; i <= 24; i++) {
    const line = (swap) => Array.from({length: 25}, (_, j) => swap ? vertex(j / 24, i / 24) : vertex(i / 24, j / 24));
    lines.push('M' + line(false).join('L'), 'M' + line(true).join('L'));
  }
  return lines.join('');
}
