const paths = {
  player: '<circle cx="12" cy="7" r="3.1"/><path d="M5 20v-2a7 7 0 0 1 14 0v2z"/>',
  players: '<circle cx="9" cy="7" r="3"/><path d="M2.5 20v-2a6.5 6.5 0 0 1 13 0v2zM16 4.5a3 3 0 0 1 0 6M17 13a5.5 5.5 0 0 1 4.5 5.4V20"/>',
  plus: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12h8m-4-4v8"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  trophy: '<path d="M8 3h8v6a4 4 0 1 1-8 0zm0 2H4v2a3 3 0 0 0 4 3m8-5h4v2a3 3 0 0 1-4 3m-4 3v6m-5 2h10"/>',
  key: '<circle cx="8" cy="9" r="4"/><path d="m11 12 8 8m-4-4 2-2m0 4 2-2"/>',
  arrow: '<path d="m9 5 7 7-7 7"/>',
};

export function menuIcon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}
