import { PHYSICS as P } from './physics.js';

export function pitchBounds(mode) {
  return { width: mode.width + 2 * P.margin, height: mode.height + 2 * P.margin };
}

export function drawPitch(svg, mode) {
  const bounds = pitchBounds(mode);
  const x = mode.width / 2, y = mode.height / 2, mouth = mode.goal / 2;
  const small = mouth + 20, large = mouth + 70;
  svg.setAttribute('viewBox', [-bounds.width / 2, -bounds.height / 2, bounds.width, bounds.height].join(' '));
  svg.innerHTML = `
    <defs>
      <linearGradient id="field-turf" x2="0" y2="1">
        <stop stop-color="#2d9258"/><stop offset="1" stop-color="#1b6540"/>
      </linearGradient>
      <pattern id="field-stripe" width="140" height="40" patternUnits="userSpaceOnUse">
        <path d="M0 0h70v40H0z" fill="#f7ffd9" opacity=".07"/>
      </pattern>
      <pattern id="field-net" width="9" height="9" patternUnits="userSpaceOnUse">
        <path d="M0 4.5 4.5 0 9 4.5 4.5 9Z" stroke="#ecfff8" stroke-opacity=".58" fill="none"/>
      </pattern>
    </defs>
    <rect x="${-bounds.width / 2}" y="${-bounds.height / 2}" width="${bounds.width}" height="${bounds.height}" fill="#174a38"/>
    <rect x="${-x}" y="${-y}" width="${mode.width}" height="${mode.height}" fill="url(#field-turf)"/>
    <rect x="${-x}" y="${-y}" width="${mode.width}" height="${mode.height}" fill="url(#field-stripe)"/>
    <g fill="none" stroke="#dbedce" stroke-width="2.6" opacity=".9">
      <path d="M${-x} ${-mouth}V${-y}H${x}V${-mouth} M${-x} ${mouth}V${y}H${x}V${mouth} M0 ${-y}V${y}"/>
      <circle r="${mode.circle}"/>
      <path d="M${-x} ${-small}h70v${2 * small}h-70 M${x} ${-small}h-70v${2 * small}h70"/>
      <path d="M${-x} ${-large}h170v${2 * large}h-170 M${x} ${-large}h-170v${2 * large}h170"/>
      <path d="M${170-x} -65a65 65 0 0 1 0 130 M${x-170} -65a65 65 0 0 0 0 130"/>
    </g>
    <circle r="3.5" fill="#dbedce"/>
    ${[-1, 1].map(side => `
      <g transform="scale(${side} 1)">
        <rect x="${x}" y="${-mouth}" width="${P.netDepth}" height="${mode.goal}" fill="#081e21" opacity=".65"/>
        <rect x="${x}" y="${-mouth}" width="${P.netDepth}" height="${mode.goal}" fill="url(#field-net)"/>
        <path d="M${x} ${-mouth}h${P.netDepth}v${mode.goal}h-${P.netDepth}" fill="none" stroke="#e5f4f4" stroke-width="3"/>
        <circle cx="${x}" cy="${-mouth}" r="${P.postRadius}" fill="#f5faff" stroke="#6e8e98" stroke-width="2"/>
        <circle cx="${x}" cy="${mouth}" r="${P.postRadius}" fill="#f5faff" stroke="#6e8e98" stroke-width="2"/>
      </g>
    `).join('')}
  `;
}
