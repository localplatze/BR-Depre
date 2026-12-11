import { makeShootoutView, paintShootout } from './shootout.js';
import { setMatchAudio } from './match-audio.js';
import { CHALLENGE_KICKS, challengeSkill } from './penalty-challenge.js';
import { normalizeAvatarConfig } from '../app-2027/src/components/avatar-engine/config.js';

const outcomes = { goal: 'Gol', saved: 'Defesa da IA', post: 'Na trave', weak: 'Chute fraco', wide: 'Pra fora' };
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Manaus' });
const pieces = new Map();

function avatarPiece(id) {
  if (!pieces.has(id)) {
    const url = `/app-2027/src/components/avatar-engine/assets/${id}.svg`;
    pieces.set(id, fetch(url).then(async response => response.ok
      ? (await response.text()).match(/<svg\b[^>]*>([\s\S]*)<\/svg>/i)?.[1] || '' : '')
      .catch(() => { pieces.delete(id); return ''; }));
  }
  return pieces.get(id);
}

async function avatarPortrait(target, saved, name) {
  if (!saved) return;
  const { parts, colors } = normalizeAvatarConfig(saved);
  const layers = ['hair-back', 'head', 'eyes', 'brows', 'nose', 'beard', 'mouth', 'hair-front', 'accessory'];
  const ids = layers.flatMap(layer => parts.filter(id => id.startsWith(layer + '-') && /^[a-z0-9-]+$/.test(id)));
  const art = (await Promise.all(ids.map(avatarPiece))).join('');
  if (!art || !target.isConnected) return;
  const swatches = { '#e4a078': colors.SKIN, '#493025': colors.HAIR, '#49352d': colors.EYE };
  const image = document.createElement('img');
  image.alt = `Avatar de ${name}`;
  const portrait = art.replace(/#e4a078|#493025|#49352d/gi, color => swatches[color.toLowerCase()] || color);
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="24 12 192 192">${portrait}</svg>`);
  target.replaceChildren(image);
}

export function attachPenaltyChallenge(root, { ready, player, esc, shieldMarkup, getIdToken }) {
  const panel = document.createElement('section');
  panel.className = 'penalty-challenge-panel';
  panel.innerHTML = `<div><h2>Desafio contra a IA</h2><p>Cinco cobranças contra um goleiro que aprende com suas escolhas.</p></div>
    <div class="room-actions"><button type="button" class="primary">Jogar contra a IA</button>
    <button type="button" class="secondary">Ver Top 10</button></div>`;
  root.querySelector('#rooms').before(panel);
  const [play, ranking] = panel.querySelectorAll('button');
  play.disabled = ranking.disabled = !ready;

  async function request(action, fields, signal) {
    const auth = await getIdToken();
    const response = await fetch('/api/admball-penalty', {
      method: 'POST', signal, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, ...fields }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Não foi possível conectar. Tente novamente.');
    return data;
  }

  function openDialog(title) {
    const controller = new AbortController();
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog penalty-challenge-dialog';
    dialog.setAttribute('aria-label', title);
    dialog.innerHTML = `<div class="penalty-challenge-heading"><h2>${title}</h2>
      <form method="dialog"><button class="secondary">Fechar</button></form></div>
      <div class="penalty-challenge-content"></div><p class="penalty-challenge-message" role="status"></p>`;
    document.body.append(dialog);
    dialog.showModal();
    dialog.addEventListener('close', () => { controller.abort(); dialog.remove(); }, { once: true });
    return {
      dialog, content: dialog.querySelector('.penalty-challenge-content'),
      message: dialog.querySelector('[role="status"]'),
      call: (action, fields) => request(action, fields, controller.signal),
    };
  }

  function showRanking() {
    const { content, message, call } = openDialog('Top 10 de Pênaltis');
    async function load() {
      content.replaceChildren();
      message.textContent = 'Carregando classificação…';
      try {
        const data = await call('ranking');
        message.textContent = data.ranking.length ? '' : 'Quem vai marcar os primeiros pontos?';
        if (!data.ranking.length) return;
        const list = document.createElement('ol');
        list.className = 'penalty-ranking';
        for (const row of data.ranking) {
          const li = document.createElement('li');
          const date = new Date(row.date);
          li.innerHTML = `<span class="penalty-ranking-avatar">${esc(row.name.slice(0, 1))}</span>
            ${shieldMarkup(row, 'penalty-ranking-crest')}
            <span class="penalty-ranking-player"><strong>${esc(row.name)}</strong>
            <time datetime="${date.toISOString()}">${dateFormat.format(date)}</time></span><b>${row.points} pts</b>`;
          list.append(li);
          void avatarPortrait(li.firstElementChild, row.avatarConfig, row.name).catch(() => {});
        }
        content.append(list);
      } catch (error) {
        if (error.name === 'AbortError') return;
        message.textContent = error.message;
        const retry = document.createElement('button');
        retry.className = 'secondary';
        retry.textContent = 'Recarregar';
        retry.onclick = load;
        content.append(retry);
      }
    }
    void load();
  }

  function startChallenge() {
    const { dialog, content, message, call } = openDialog('Desafio contra a IA');
    dialog.classList.add('penalty-challenge-game');
    content.innerHTML = `<p>Gol rende de 100 a 140 pontos, conforme força e precisão. Defesa em chute no alvo rende de 15 a 30. Trave vale 10. Chute fraco ou fora vale 0.</p>
      <div class="penalty-challenge-progress"><span></span><b>0 pts</b></div><div class="penalty-challenge-field"></div>
      <div class="penalty-challenge-actions"><button class="primary" type="button">Começar</button></div>`;
    const field = content.querySelector('.penalty-challenge-field');
    const progress = content.querySelector('.penalty-challenge-progress span');
    const total = content.querySelector('.penalty-challenge-progress b');
    const button = content.querySelector('.penalty-challenge-actions button');
    let stage, token, nextTimer, round = 1, points = 0, busy = false;
    const state = { round, shooter: 'blue', phase: 'pick', skill: { blue: challengeSkill } };
    const players = [{ ...player, team: 'blue' }, { name: 'Goleiro IA', team: 'red' }];
    const paint = (selected = false) => paintShootout(stage, state, 'blue', selected, players);
    dialog.addEventListener('close', () => {
      clearTimeout(nextTimer);
      stage?.stopReplay?.();
      stage?.avatars?.dispose();
      setMatchAudio(false);
    }, { once: true });

    async function save() {
      button.disabled = true;
      message.textContent = 'Conferindo classificação…';
      try {
        const { place } = await call('finish', { token });
        if (!dialog.open) return;
        message.textContent = place ? `${points} pontos · ${place}º lugar no Top 10!`
          : `${points} pontos nesta tentativa.`;
        button.textContent = 'Ver Top 10';
        button.onclick = () => { dialog.close(); showRanking(); };
      } catch (error) {
        if (error.name === 'AbortError') return;
        message.textContent = error.message;
        button.textContent = 'Tentar publicar novamente';
      } finally {
        button.disabled = false;
      }
    }

    async function shoot(choice) {
      if (busy || state.phase !== 'pick') return;
      busy = true;
      message.textContent = 'Calculando cobrança…';
      paint(true);
      try {
        const data = await call('kick', { token, choice });
        if (!dialog.open) return;
        token = data.token;
        points = data.total;
        Object.assign(state, { phase: 'replay', replay: data.replay, until: Date.now() + 2100 });
        message.textContent = '';
        paint();
        nextTimer = setTimeout(() => {
          total.textContent = `${points} pts`;
          message.textContent = `${outcomes[data.replay.outcome]} · +${data.points} pts`;
          button.hidden = false;
          if (round === CHALLENGE_KICKS) {
            button.textContent = 'Salvando pontuação…';
            button.onclick = save;
            void save();
            return;
          }
          button.textContent = 'Próxima cobrança';
          button.onclick = next;
          button.focus();
        }, 1450);
      } catch (error) {
        if (error.name === 'AbortError') return;
        message.textContent = error.message;
        paint();
        stage.querySelector('.penalty-stick').focus();
      } finally {
        busy = false;
      }
    }

    function next() {
      state.round = ++round;
      state.phase = 'pick';
      progress.textContent = `Cobrança ${round} de ${CHALLENGE_KICKS}`;
      message.textContent = '';
      button.hidden = true;
      paint();
      stage.querySelector('.penalty-stick').focus();
    }

    button.onclick = async () => {
      button.disabled = true;
      message.textContent = 'Preparando o desafio…';
      try {
        ({ token } = await call('start'));
        if (!dialog.open) return;
        setMatchAudio(true);
        stage = makeShootoutView(field, shoot, { website: true });
        progress.textContent = `Cobrança 1 de ${CHALLENGE_KICKS}`;
        button.hidden = true;
        message.textContent = '';
        paint();
        stage.querySelector('.penalty-stick').focus();
      } catch (error) {
        if (error.name !== 'AbortError') message.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
  }

  play.onclick = startChallenge;
  ranking.onclick = showRanking;
}
