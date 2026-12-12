import { PHYSICS as P } from './physics.js';

export function pitchBounds(mode) {
  return { width: mode.width + 2 * P.margin, height: mode.height + 2 * P.margin };
}

function drawGoal(line, mouth, side) {
  const back = line + P.netDepth;
  const roof = line + 9;
  const depth = 12;
  const footprint = `M${line} ${-mouth}H${back}V${mouth}H${line}Z`;
  const frame = `M${line} ${-mouth}L${roof} ${-mouth-depth}V${mouth-depth}L${line} ${mouth}
    M${roof} ${-mouth-depth}L${back} ${-mouth}V${mouth}L${roof} ${mouth-depth}`;
  return `
    <g transform="scale(${side} 1)">
      <path d="${footprint}" fill="#061d15" opacity=".48" transform="translate(0 7)"/>
      <path d="${footprint}" fill="url(#net-shade)"/>
      <path d="M${roof} ${-mouth-depth}L${back} ${-mouth}V${mouth}L${roof} ${mouth-depth}Z"
        fill="url(#field-net)"/>
      <path d="M${line} ${-mouth}L${roof} ${-mouth-depth}L${back} ${-mouth}Z
        M${line} ${mouth}L${roof} ${mouth-depth}L${back} ${mouth}Z"
        fill="url(#field-net)" stroke="#b3c8c7" stroke-width="1"/>
      <path d="${frame}" fill="none" stroke="#132f30" stroke-width="6"
        stroke-linecap="round" stroke-linejoin="round"/>
      <path d="${frame}" fill="none" stroke="url(#goal-metal)" stroke-width="3.5"
        stroke-linecap="round" stroke-linejoin="round"/>
    </g>`;
}

export function drawPitch(svg, mode, { turf = 'classic', lighting = 'day' } = {}) {
  const bounds = pitchBounds(mode);
  const x = mode.width / 2, y = mode.height / 2, mouth = mode.goal / 2;
  const small = mouth + 20, large = mouth + 70;
  const night = lighting === 'night';
  const stripe = turf === 'fine' ? 36 : 70;
  const stripeArt = turf === 'checker' ? `M0 0h${stripe}v40H0z M${stripe} 40h${stripe}v40h-${stripe}z`
    : `M0 0h${stripe}v40H0z`;
  svg.setAttribute('viewBox', [-bounds.width / 2, -bounds.height / 2, bounds.width, bounds.height].join(' '));
  svg.innerHTML = `
    <defs>
      <linearGradient id="field-turf" x2="0" y2="1">
        <stop stop-color="${night ? '#37654a' : '#639c38'}"/><stop offset="1" stop-color="${night ? '#234933' : '#4d832e'}"/>
      </linearGradient>
      <pattern id="field-stripe" width="${stripe * 2}" height="${turf === 'checker' ? 80 : 40}" patternUnits="userSpaceOnUse" patternTransform="${turf === 'diagonal' ? 'rotate(28)' : 'rotate(0)'}">
        <path d="${stripeArt}" fill="#dbef90" opacity="${turf === 'plain' ? 0 : .18}"/>
      </pattern>
      <pattern id="field-grain" width="128" height="128" patternUnits="userSpaceOnUse">
        <image href="/admball/turf-grain.png" width="128" height="128"/>
      </pattern>
      <pattern id="field-net" width="9" height="9" patternUnits="userSpaceOnUse">
        <path d="M0 4.5 4.5 0 9 4.5 4.5 9Z" stroke="#ecfff8" stroke-opacity=".58" fill="none"/>
      </pattern>
      <linearGradient id="net-shade">
        <stop stop-color="#244f44" stop-opacity=".15"/>
        <stop offset="1" stop-color="#06191c" stop-opacity=".72"/>
      </linearGradient>
      <linearGradient id="goal-metal" x2="0" y2="1">
        <stop stop-color="#fff"/><stop offset=".55" stop-color="#d7eaed"/><stop offset="1" stop-color="#7d9ca4"/>
      </linearGradient>
    </defs>
    <rect x="${-bounds.width / 2}" y="${-bounds.height / 2}" width="${bounds.width}" height="${bounds.height}" fill="${night ? '#0d2b2a' : '#174a38'}"/>
    <rect x="${-x}" y="${-y}" width="${mode.width}" height="${mode.height}" fill="url(#field-turf)"/>
    <rect x="${-x}" y="${-y}" width="${mode.width}" height="${mode.height}" fill="url(#field-stripe)"/>
    <rect x="${-x}" y="${-y}" width="${mode.width}" height="${mode.height}" fill="url(#field-grain)"/>
    <g fill="none" stroke="#dbedce" stroke-width="2.6" opacity=".9">
      <path d="M${-x} ${-mouth}V${-y}H${x}V${-mouth} M${-x} ${mouth}V${y}H${x}V${mouth} M0 ${-y}V${y}"/>
      <circle r="${mode.circle}"/>
      <path class="kickoff-midline" d="M0 ${-y}V${y}"/>
      <path class="kickoff-arc kickoff-arc-blue" d="M0 ${-mode.circle}A${mode.circle} ${mode.circle} 0 0 0 0 ${mode.circle}"/>
      <path class="kickoff-arc kickoff-arc-red" d="M0 ${-mode.circle}A${mode.circle} ${mode.circle} 0 0 1 0 ${mode.circle}"/>
      <path d="M${-x} ${-small}h70v${2 * small}h-70 M${x} ${-small}h-70v${2 * small}h70"/>
      <path d="M${-x} ${-large}h170v${2 * large}h-170 M${x} ${-large}h-170v${2 * large}h170"/>
      <path d="M${170-x} -65a65 65 0 0 1 0 130 M${x-170} -65a65 65 0 0 0 0 130"/>
    </g>
    <circle r="3.5" fill="#dbedce"/>
    ${drawGoal(x, mouth, -1)}
    ${drawGoal(x, mouth, 1)}
  `;
}
