export async function showAvatarPreview(loadConfig) {
  const dialog = document.createElement('dialog');
  dialog.className = 'avatar-3d-dialog';
  dialog.setAttribute('aria-label', 'Prévia do avatar 3D');
  dialog.innerHTML = `<form method="dialog"><button class="secondary">Fechar</button></form>
    <p role="status">Carregando avatar…</p>
    <canvas aria-label="Modelo do avatar de corpo inteiro" hidden></canvas>
    <button type="button" class="secondary" data-turn hidden>Girar avatar</button>
    <button type="button" class="secondary" data-detail hidden>Ver rosto</button>`;
  const status = dialog.querySelector('[role="status"]');
  const canvas = dialog.querySelector('canvas');
  const turn = dialog.querySelector('[data-turn]');
  const detail = dialog.querySelector('[data-detail]');
  let dispose;
  dialog.addEventListener('close', () => {
    dispose?.();
    dialog.remove();
  }, { once: true });
  document.body.append(dialog);
  dialog.showModal();
  try {
    const [{ mountAvatarPreview }, config] = await Promise.all([import('./preview.js'), loadConfig()]);
    if (!dialog.open) return;
    canvas.hidden = false;
    dispose = await mountAvatarPreview(canvas, config, turn, detail);
    if (!dialog.open) return;
    turn.hidden = false;
    detail.hidden = false;
    status.textContent = config ? 'Avatar do seu perfil' : 'Avatar padrão';
  } catch {
    canvas.hidden = true;
    status.textContent = 'Não foi possível abrir a prévia 3D.';
  }
}
