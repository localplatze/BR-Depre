import * as THREE from 'three';

const SIZE = 512;

export function makeJerseyTexture(kit) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const { JERSEY: base, TRIM: trim, NUMBER: numberColor } = kit.colors;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.fillStyle = trim;
  ctx.beginPath();
  switch (kit.jersey) {
    case 'vertical':
    case 'pinstripe': {
      const stripe = kit.jersey === 'vertical' ? 20 : 5;
      for (const x of [30, 82, 430, 482]) ctx.rect(x - stripe / 2, 65, stripe, 447);
      break;
    }
    case 'horizontal':
      for (const y of [148, 263, 378]) ctx.rect(0, y, SIZE, 48);
      break;
    case 'diagonal':
      ctx.moveTo(0, 212); ctx.lineTo(127, 328); ctx.lineTo(127, 391); ctx.lineTo(0, 275); ctx.closePath();
      ctx.moveTo(SIZE, 212); ctx.lineTo(385, 96); ctx.lineTo(385, 159); ctx.lineTo(SIZE, 275); ctx.closePath();
      break;
    case 'split':
      ctx.rect(0, 58, 128, SIZE);
      ctx.rect(256, 58, 128, SIZE);
      break;
    case 'central':
      ctx.rect(0, 58, 28, SIZE);
      ctx.rect(SIZE - 28, 58, 28, SIZE);
      break;
    case 'chevron':
      for (const [x, direction] of [[0, 1], [SIZE, -1]]) {
        ctx.moveTo(x, 224);
        ctx.lineTo(x + direction * 122, 136);
        ctx.lineTo(x + direction * 122, 182);
        ctx.lineTo(x, 269);
        ctx.closePath();
      }
      break;
    case 'shoulder': ctx.rect(0, 52, SIZE, 78); break;
    case 'retro': ctx.rect(0, 226, SIZE, 68); break;
  }
  ctx.fill();

  // A restrained weave and two edge seams add detail on close camera shots.
  ctx.strokeStyle = '#ffffff14';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = 4; y < SIZE; y += 5) {
    ctx.moveTo(0, y);
    ctx.lineTo(SIZE, y);
  }
  ctx.stroke();
  const lighting = ctx.createLinearGradient(0, 0, SIZE, 0);
  lighting.addColorStop(0, '#ffffff07');
  lighting.addColorStop(.25, '#09132634');
  lighting.addColorStop(.5, '#ffffff09');
  lighting.addColorStop(.75, '#09132634');
  lighting.addColorStop(1, '#ffffff07');
  ctx.fillStyle = lighting;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.strokeStyle = '#ffffff54';
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  for (const x of [126, 386]) { ctx.moveTo(x, 107); ctx.lineTo(x, 500); }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = trim;
  ctx.fillRect(0, 0, SIZE, kit.collar === 'polo' ? 53 : 28);
  ctx.fillRect(0, 493, SIZE, 5);

  if (kit.collar === 'v') {
    ctx.beginPath();
    ctx.moveTo(0, 68); ctx.lineTo(35, 25); ctx.lineTo(23, 25); ctx.lineTo(0, 51); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(SIZE, 68); ctx.lineTo(SIZE - 35, 25); ctx.lineTo(SIZE - 23, 25); ctx.lineTo(SIZE, 51); ctx.fill();
  }
  if (kit.number) {
    ctx.save();
    ctx.translate(256, 268);
    ctx.scale(.68, 1);
    ctx.font = '900 265px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#081321';
    ctx.lineWidth = 8;
    ctx.strokeText(kit.number, 0, 0, 232);
    ctx.fillStyle = numberColor;
    ctx.fillText(kit.number, 0, 0, 232);
    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
