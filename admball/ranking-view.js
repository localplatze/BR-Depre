import { TROPHIES } from './ranking.js';
import { menuIcon } from './menu-icons.js';

export function mountRanking(container, { getToken, identity, escape, onBack }) {
  let scope = 'season';
  let request = 0;
  container.innerHTML = `<section class="admball-ranking">
    <button type="button" class="secondary ranking-back" data-back>‹ Voltar</button>
    <header class="ranking-heading">
      <div class="ranking-title"><span class="football-social-icon">${menuIcon('trophy')}</span>
        <div><h1>Ranking</h1><p>3 pontos por vitória · 1 por empate</p></div></div>
      <div class="admball-ranking-tabs" aria-label="Período">
        <button type="button" class="secondary" data-scope="season">Temporada</button>
        <button type="button" class="secondary" data-scope="all">Geral</button>
      </div>
    </header>
    <p data-status role="status"></p>
    <div data-ranking-results></div>
  </section>`;
  container.querySelector('[data-back]').onclick = onBack;
  const status = container.querySelector('[data-status]');
  const results = container.querySelector('[data-ranking-results]');
  const tabs = [...container.querySelectorAll('[data-scope]')];
  for (const tab of tabs) tab.onclick = () => {
    if (scope === tab.dataset.scope) return;
    scope = tab.dataset.scope;
    void load(1);
  };

  function showPlayer(player, opener) {
    const dialog = document.createElement('dialog');
    dialog.className = 'solo-field-dialog admball-ranking-profile';
    dialog.setAttribute('aria-labelledby', 'rankingPlayerTitle');
    dialog.innerHTML = `<form method="dialog">
      <h2 id="rankingPlayerTitle">${identity(player)} ${escape(player.name)}</h2>
      <dl>${[
        ['Posição', player.position], ['Pontos', player.points], ['Partidas', player.played],
        ['Vitórias', player.wins], ['Empates', player.draws], ['Derrotas', player.losses],
        ['Gols registrados', player.gamesWithGoalTracking ? player.goals : '—'],
        ['Gols do time', player.teamGoals], ['Gols sofridos pelo time', player.teamGoalsAgainst],
        ['Maior sequência de vitórias', player.bestStreak],
      ].map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>
      <h3>Troféus</h3>
      <p>${player.trophies.length ? player.trophies.map(id => TROPHIES[id]).filter(Boolean).join(' · ') : 'Nenhum troféu conquistado.'}</p>
      <button class="secondary">Fechar</button>
    </form>`;
    dialog.addEventListener('close', () => { dialog.remove(); opener.focus(); }, { once: true });
    document.body.append(dialog);
    dialog.showModal();
  }

  async function load(page) {
    const current = ++request;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.scope === scope));
    status.textContent = 'Carregando ranking…';
    results.replaceChildren();
    try {
      const token = await getToken();
      const response = await fetch(`/api/admball-result?scope=${scope}&page=${page}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Falha ao carregar o ranking.');
      const data = await response.json();
      if (current !== request || !results.isConnected) return;
      status.textContent = scope === 'season' ? `Temporada ${data.year}` : 'Todas as temporadas';
      if (!data.rows.length) {
        results.innerHTML = `<div class="ranking-empty">${menuIcon('trophy')}<p>Ainda não há partidas entre pessoas neste período.</p></div>`;
        return;
      }
      results.innerHTML = `
        ${data.mine ? `<button type="button" class="secondary ranking-mine" data-my-stats>
          <span>Minha posição</span><strong>${data.mine.position}º</strong><span>${data.mine.points} pts</span>
          ${menuIcon('arrow')}</button>` : ''}
        <div class="ranking-table">
        <table>
          <thead><tr><th scope="col">Pos.</th><th scope="col">Jogador</th><th scope="col">Pontos</th><th scope="col">Troféus</th></tr></thead>
          <tbody>${data.rows.map((player, index) => `<tr><td><span class="ranking-position${player.position <= 3 ? ' podium-' + player.position : ''}">${player.position}º</span></td>
            <td><button type="button" data-profile="${index}">${identity(player)} ${escape(player.name)}</button></td>
            <td class="ranking-points">${player.points}</td><td>${player.trophies.length}</td></tr>`).join('')}</tbody>
        </table>
        </div>
        ${data.pages > 1 ? `<nav aria-label="Páginas do ranking">
          <button type="button" class="secondary" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>Anterior</button>
          <span>${data.page} de ${data.pages}</span>
          <button type="button" class="secondary" data-page="${data.page + 1}" ${data.page >= data.pages ? 'disabled' : ''}>Próxima</button>
        </nav>` : ''}`;
      for (const button of results.querySelectorAll('[data-profile]')) {
        button.onclick = () => showPlayer(data.rows[Number(button.dataset.profile)], button);
      }
      results.querySelector('[data-my-stats]')?.addEventListener('click', event => showPlayer(data.mine, event.currentTarget));
      for (const button of results.querySelectorAll('[data-page]')) button.onclick = () => void load(Number(button.dataset.page));
    } catch {
      if (current !== request || !results.isConnected) return;
      status.textContent = 'Não foi possível carregar o ranking.';
      const retry = document.createElement('button');
      retry.className = 'secondary';
      retry.type = 'button';
      retry.textContent = 'Tentar novamente';
      retry.onclick = () => void load(page);
      results.append(retry);
    }
  }

  void load(1);
}
