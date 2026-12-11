import { bracketRounds, roundLabel, roundMatches } from './tournament.js';

const statusLabel = { waiting: 'Inscrições abertas', playing: 'Em andamento', finished: 'Encerrado' };

export function paintTournamentScreen(root, context) {
  const { tournaments, view, mode, uid, waiting, busy, error, esc, rooms, onNavigate, onAction, onRoom } = context;
  const entry = view === 'list' ? null : tournaments[view];
  const name = id => esc(entry?.entrants?.[id]?.name || 'Jogador');
  const disabled = busy || waiting ? 'disabled' : '';
  const action = (label, operation, extra = '') =>
    `<button type="button" class="secondary" data-tournament-action="${operation}" ${extra} ${disabled}>${label}</button>`;
  let body;
  if (waiting) {
    body = '<p role="status">Carregando campeonatos…</p>';
  } else if (!entry) {
    const list = Object.entries(tournaments).filter(([, item]) => item.mode === mode)
      .sort(([, a], [, b]) => Number(a.status === 'finished') - Number(b.status === 'finished') || b.createdAt - a.createdAt);
    body = `<form class="tournament-create" id="tournamentCreate">
      <label>Nome <input name="name" maxlength="50" placeholder="Campeonato de amigos"></label>
      <label>Jogadores <select name="size"><option>2</option><option selected>4</option><option>8</option></select></label>
      <button class="primary" ${disabled}>Criar campeonato</button>
    </form>
    ${list.length ? list.map(([id, item]) => `<article class="room tournament-list-entry"><div>
      <h2>${esc(item.name)}</h2><p>${statusLabel[item.status]} · ${item.size} jogadores</p>
    </div><button type="button" class="secondary" data-tournament-open="${esc(id)}">Ver chave</button></article>`).join('')
      : '<p>Nenhum campeonato neste modo.</p>'}`;
  } else {
    const entrants = Object.entries(entry.entrants || {}).sort(([, a], [, b]) => a.seed - b.seed);
    const joined = entrants.some(([id]) => id === uid);
    const organizer = entry.organizer === uid;
    if (entry.status === 'waiting') {
      body = `<h2>Inscritos ${entrants.length}/${entry.size}</h2>
        <ol class="tournament-entrants">${entrants.map(([id]) => `<li>${name(id)}${id === entry.organizer ? ' · Organizador' : ''}</li>`).join('')}</ol>
        <div class="tournament-actions">
          ${!joined && entrants.length < entry.size ? action('Inscrever-se', 'join') : ''}
          ${joined && !organizer ? action('Sair das inscrições', 'leave') : ''}
          ${organizer ? (entrants.length === entry.size ? action('Iniciar campeonato', 'start') : '') + action('Cancelar campeonato', 'cancel') : ''}
        </div>`;
    } else {
      const current = entry.currentRound;
      const rounds = bracketRounds(entry);
      const currentMatches = roundMatches(rounds.find(round => round.number === current));
      const playing = entry.status === 'playing';
      const done = currentMatches.filter(match => match.winner).length;
      const myMatch = currentMatches.find(match => match.blue === uid || match.red === uid);
      const waitingText = myMatch?.winner === uid
        ? 'Classificado. A próxima fase abre quando todos os confrontos terminarem.'
        : joined && (!myMatch || myMatch.winner) ? 'Você pode acompanhar os demais confrontos.' : '';
      body = `${entry.champion ? `<h2 class="tournament-champion">Campeão · ${name(entry.champion)}</h2>` : ''}
        ${playing ? `<p role="status">${done} de ${currentMatches.length} jogos concluídos. ${waitingText}</p>` : ''}
        <div class="tournament-bracket">${rounds.map(round => `<section aria-label="${roundLabel(entry.size, round.number)}">
          <h2>${roundLabel(entry.size, round.number)}</h2>
          ${roundMatches(round).map(match => {
            const mine = [match.blue, match.red].includes(uid);
            const canEnter = playing && round.number === current && mine && !match.winner && rooms[match.roomId];
            const result = match.winner ? (match.forfeitedBy ? 'Vitória por desistência' : 'Finalizado')
              : rooms[match.roomId]?.status === 'playing' ? 'Em jogo' : 'Aguardando jogadores';
            return `<article class="tournament-match">
              <small>${result}</small>
              ${['blue', 'red'].map((side, index) => `<div class="tournament-player${match.winner === match[side] ? ' tournament-winner' : ''}">
                <span>${name(match[side])}</span><b>${Number.isSafeInteger(match.score?.[index]) ? match.score[index] : '–'}</b>
              </div>`).join('')}
              ${canEnter ? `<div class="tournament-actions"><button type="button" class="primary" data-tournament-room="${esc(match.roomId)}" ${disabled}>Entrar no confronto</button>
                ${action('Desistir do confronto', 'forfeit', `data-room="${esc(match.roomId)}"`)}</div>` : ''}
            </article>`;
          }).join('')}
        </section>`).join('')}</div>`;
    }
  }
  root.innerHTML = `<section class="tournament-screen">
    <button type="button" class="secondary" id="tournamentBack">${entry ? 'Campeonatos' : 'Voltar às salas'}</button>
    <h1>${entry ? esc(entry.name) : 'Campeonatos'}</h1>
    <p>${mode === 'shootout' ? 'Duelo de Pênaltis' : 'Futebol Online'}${entry ? ` · ${statusLabel[entry.status]}` : ''}</p>
    ${entry?.status === 'waiting' && mode === 'football' ? '<p>Confrontos de 2 minutos. Em caso de empate, o próximo gol decide.</p>' : ''}
    ${error ? `<p class="login-error" role="alert">${esc(error)}</p>` : ''}
    ${body}
  </section>`;
  root.querySelector('#tournamentBack').onclick = () => onNavigate(entry ? 'list' : null);
  root.querySelector('#tournamentCreate')?.addEventListener('submit', event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onAction('create', { size: Number(fields.get('size')), name: fields.get('name'), mode });
  });
  for (const button of root.querySelectorAll('[data-tournament-open]')) {
    button.onclick = () => onNavigate(button.dataset.tournamentOpen);
  }
  for (const button of root.querySelectorAll('[data-tournament-action]')) {
    button.onclick = () => onAction(button.dataset.tournamentAction, { id: view, roomId: button.dataset.room });
  }
  for (const button of root.querySelectorAll('[data-tournament-room]')) {
    button.onclick = () => onRoom(button.dataset.tournamentRoom);
  }
}
