const ACTIONS = ['sprint', 'power', 'kick'];
const LABELS = { sprint: 'Sprint', power: 'Power', kick: 'Chute' };
const DEFAULTS = { order: ACTIONS, size: 100, opacity: 100 };
const SLOTS = ['top', 'left', 'right'];

function inRange(value, min, max, fallback) {
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback;
}

function normalize(value) {
  if (!value || value.useDefault === true) return null;
  const { order } = value;
  return {
    order: Array.isArray(order) && order.length === ACTIONS.length &&
      ACTIONS.every(action => order.includes(action)) ? order : [...ACTIONS],
    size: inRange(value.size, 80, 120, 100),
    opacity: inRange(value.opacity, 55, 100, 100),
  };
}

function applyLayout(group, preferences) {
  group.classList.toggle('custom-actions', Boolean(preferences));
  group.style.setProperty('--action-scale', (preferences?.size ?? 100) / 100);
  group.style.setProperty('--action-opacity', (preferences?.opacity ?? 100) / 100);
  for (const button of group.querySelectorAll('button[data-control]')) {
    if (preferences) button.dataset.controlSlot = SLOTS[preferences.order.indexOf(button.dataset.control)];
    else delete button.dataset.controlSlot;
  }
}

export function createControlSettings(group, readRemote, writeRemote) {
  let uid = null;
  let preferences = null;
  let revision = 0;
  let pending = Promise.resolve();
  const cacheKey = user => `admball.controls.v1.${user}`;

  for (const action of ACTIONS) group.querySelector('#' + action).dataset.control = action;

  async function load(user) {
    if (uid === user) return;
    uid = user;
    const token = ++revision;
    preferences = null;
    let cached;
    try { cached = JSON.parse(localStorage.getItem(cacheKey(user))); } catch {}
    preferences = normalize(cached?.value);
    applyLayout(group, preferences);
    if (cached?.dirty) {
      void sync(user, cached.value);
      return;
    }
    try {
      const remote = await readRemote(user);
      if (revision !== token || !remote) return;
      preferences = normalize(remote);
      applyLayout(group, preferences);
      cache(user, remote, false);
    } catch { /* Keep the last settings available on this device. */ }
  }

  function cache(user, value, dirty) {
    try { localStorage.setItem(cacheKey(user), JSON.stringify({ value, dirty })); } catch {}
  }

  function sync(user, value) {
    const token = revision;
    pending = pending.catch(() => {}).then(() => writeRemote(user, value)).then(() => {
      if (revision === token) cache(user, value, false);
    });
    return pending.then(() => true, () => false);
  }

  function open(opener) {
    if (document.querySelector('#personalControls')) return;
    let draft = preferences ? { ...preferences, order: [...preferences.order] } : null;
    const dialog = document.createElement('dialog');
    dialog.id = 'personalControls';
    dialog.className = 'control-settings-dialog';
    dialog.setAttribute('aria-labelledby', 'controlSettingsTitle');
    dialog.innerHTML = `<form>
      <h2 id="controlSettingsTitle">Meus controles</h2>
      <div class="control-settings-body">
        <div class="control-preview" aria-label="Prévia dos controles">
          <div class="control-preview-actions">
            <button type="button" tabindex="-1" data-control="sprint">Sprint</button>
            <button type="button" tabindex="-1" data-control="power">Power</button>
            <button type="button" tabindex="-1" data-control="kick">Chute</button>
          </div>
        </div>
        <div class="control-fields">
          <label>Tamanho <output id="controlSize"></output>
            <input name="size" type="range" min="80" max="120" step="5"></label>
          <label>Opacidade <output id="controlOpacity"></output>
            <input name="opacity" type="range" min="55" max="100" step="5"></label>
          <div class="control-order">${['Topo', 'Esquerda', 'Direita'].map((label, index) =>
            `<label>${label}<select data-slot="${index}">${ACTIONS.map(action =>
              `<option value="${action}">${LABELS[action]}</option>`).join('')}</select></label>`).join('')}</div>
        </div>
      </div>
      <p role="status"></p>
      <footer><button type="button" class="secondary" data-reset>Restaurar padrão</button>
        <button type="button" class="secondary" data-cancel>Cancelar</button>
        <button type="submit" class="primary">Salvar</button></footer>
    </form>`;
    const form = dialog.querySelector('form');
    const selectors = [...form.querySelectorAll('[data-slot]')];
    const preview = form.querySelector('.control-preview-actions');
    function refresh() {
      const value = draft ?? DEFAULTS;
      for (const key of ['size', 'opacity']) form.elements[key].value = value[key];
      form.querySelector('#controlSize').textContent = `${value.size}%`;
      form.querySelector('#controlOpacity').textContent = `${value.opacity}%`;
      selectors.forEach((select, index) => { select.value = value.order[index]; });
      applyLayout(preview, draft);
    }
    for (const input of form.querySelectorAll('input')) input.oninput = () => {
      draft = { ...(draft ?? DEFAULTS), [input.name]: Number(input.value) };
      refresh();
    };
    selectors.forEach((select, index) => {
      select.onchange = () => {
        const order = [...(draft ?? DEFAULTS).order];
        const previous = order.indexOf(select.value);
        [order[index], order[previous]] = [order[previous], order[index]];
        draft = { ...(draft ?? DEFAULTS), order };
        refresh();
      };
    });
    form.querySelector('[data-reset]').onclick = () => { draft = null; refresh(); };
    form.querySelector('[data-cancel]').onclick = () => dialog.close();
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (opener.isConnected) opener.focus();
      else document.querySelector('#lobbyControlSettings')?.focus();
    }, { once: true });
    form.onsubmit = async event => {
      event.preventDefault();
      if (form.querySelector('button[type="submit"]').disabled) return;
      revision++;
      preferences = draft;
      applyLayout(group, preferences);
      const value = draft ?? { useDefault: true };
      if (!uid) { dialog.close(); return; }
      cache(uid, value, true);
      form.querySelector('button[type="submit"]').disabled = true;
      if (await sync(uid, value)) dialog.close();
      else {
        form.querySelector('[role="status"]').textContent = 'Salvo neste aparelho. A sincronização será retomada ao reabrir o jogo.';
        const cancel = form.querySelector('[data-cancel]');
        cancel.textContent = 'Fechar';
        form.querySelector('button[type="submit"]').disabled = false;
      }
    };
    refresh();
    document.body.append(dialog);
    dialog.showModal();
  }

  return { load, open };
}
