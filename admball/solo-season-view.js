import {
  DIVISIONS, clubDivision, createSeason, nextSeasonGame, playSeasonRound,
  seasonFinished, seasonTable, startNextSeason,
} from './solo-season.js';
import { SOLO_MATCH_TIMES } from './match-contract.js';

const durationOptions = selected => SOLO_MATCH_TIMES.map(time =>
  `<option value="${time}"${time === selected ? ' selected' : ''}>${time / 60} min</option>`).join('');

export function createSoloSeasonView({ root, escape, shieldMarkup, loadCatalog, getUser, back, play }) {
  let selectedTier, selectedGroup, selectedPhase, selectedRound;
  let notice = '';
  let unsavedResult;
  const key = () => `admball.solo-season.v1.${getUser()}`;

  function read() {
    const saved = localStorage.getItem(key());
    if (!saved) return null;
    const season = JSON.parse(saved);
    if (season.version !== 1 || !season.clubs?.[season.clubId] || !DIVISIONS.every(tier => season.divisions?.[tier]?.phases?.length)) {
      throw new Error('Temporada incompatível.');
    }
    return season;
  }

  function write(season) {
    localStorage.setItem(key(), JSON.stringify(season));
  }

  function record(game, score) {
    try {
      const season = read();
      const next = season && nextSeasonGame(season);
      if (!season || season.campaignId !== game.campaignId || season.year !== game.year || !next ||
          ['home', 'away', 'phase', 'round'].some(field => next[field] !== game[field])) {
        notice = 'A temporada já avançou em outra tela.';
        unsavedResult = null;
        return;
      }
      playSeasonRound(season, game.playerHome ? score : [...score].reverse());
      write(season);
      notice = 'Resultado salvo neste aparelho.';
      unsavedResult = null;
      selectedPhase = selectedRound = undefined;
    } catch {
      unsavedResult = { uid: getUser(), game, score };
      notice = 'O aparelho não salvou o resultado. Tente salvar de novo.';
    }
  }

  function change(mutator) {
    try {
      const season = read();
      if (!season) return;
      mutator(season);
      write(season);
      notice = '';
      selectedPhase = selectedRound = undefined;
      render();
    } catch {
      root.querySelector('#soloSeasonNotice').textContent = 'O aparelho não salvou a temporada. Tente novamente.';
    }
  }

  function render() {
    root.innerHTML = `<section id="soloSeason" class="solo-season">
      <div class="season-heading"><button class="secondary" id="soloSeasonBack">Voltar</button><h1>Campeonato brasileiro</h1></div>
      <p id="soloSeasonNotice" role="status">${escape(notice)}</p><div id="soloSeasonBody"></div>
    </section>`;
    root.querySelector('#soloSeasonBack').onclick = back;
    const body = root.querySelector('#soloSeasonBody');
    try {
      const season = read();
      if (season) renderSeason(body, season);
      else void renderSetup(body);
    } catch {
      body.textContent = 'Não foi possível abrir a temporada no armazenamento deste aparelho.';
    }
  }

  async function renderSetup(body) {
    body.textContent = 'Carregando clubes…';
    let catalog;
    try {
      catalog = await loadCatalog();
    } catch {
      if (!body.isConnected) return;
      body.innerHTML = '<p>Não foi possível carregar os clubes.</p><button class="secondary" type="button">Tentar novamente</button>';
      body.querySelector('button').onclick = () => void renderSetup(body);
      return;
    }
    if (!body.isConnected) return;
    body.innerHTML = `<form class="season-form">
      <div class="solo-settings">
        <label>Seu clube<select name="club">${DIVISIONS.map(tier => `<optgroup label="Série ${tier}">${[...catalog[tier]].sort((a, b) =>
          a.name.localeCompare(b.name, 'pt-BR')).map(club => `<option value="${escape(club.id)}">${escape(club.name)}</option>`).join('')}</optgroup>`).join('')}</select></label>
        <label>Começar<select name="start"><option value="start">Na primeira rodada</option><option value="late">Na reta final da primeira fase</option></select></label>
        <label>Dificuldade<select name="difficulty"><option value="easy">Fácil</option><option value="medium" selected>Média</option><option value="hard">Difícil</option></select></label>
        <label>Duração das partidas<select name="duration">${durationOptions(120)}</select></label>
      </div>
      <p>Elencos de 2026. Você joga pelo seu clube e o ADMBall simula os demais jogos. A temporada fica salva neste aparelho.</p>
      <button type="submit" class="primary">Criar temporada</button>
    </form>`;
    body.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget));
      try {
        if (read()) { render(); return; }
        const season = createSeason(catalog, values.club, values.start);
        season.campaignId = crypto.randomUUID();
        season.difficulty = values.difficulty;
        season.durationSeconds = Number(values.duration);
        write(season);
        selectedTier = undefined;
        notice = '';
        render();
      } catch {
        root.querySelector('#soloSeasonNotice').textContent = 'Não foi possível criar a temporada neste aparelho.';
      }
    };
  }

  function renderSeason(body, season) {
    const userTier = clubDivision(season);
    const userClub = season.clubs[season.clubId];
    const tier = selectedTier ?? userTier;
    const division = season.divisions[tier];
    const phaseIndex = selectedPhase ?? division.phases.length - 1;
    const phase = division.phases[phaseIndex];
    const groups = phase.groups || division.phases[0].groups;
    const playerGroup = groups.findIndex(group => group.includes(season.clubId));
    const group = selectedGroup ?? Math.max(0, playerGroup);
    const round = selectedRound ?? Math.min(phase.cursor, phase.rounds.length - 1);
    const next = nextSeasonGame(season);
    const finished = seasonFinished(season);
    const duration = SOLO_MATCH_TIMES.includes(season.durationSeconds) ? season.durationSeconds : 120;
    const retry = unsavedResult?.uid === getUser();
    const club = id => season.clubs[id];
    const name = id => escape(club(id)?.name || '—');
    const identity = id => `<span class="season-club">${shieldMarkup(club(id), 'season-crest')}<span>${name(id)}</span></span>`;
    const option = (value, text, current) => `<option value="${value}" ${value === current ? 'selected' : ''}>${text}</option>`;
    const rows = seasonTable(season, tier, group, phase.groups ? phaseIndex : 0);
    const fixtures = phase.rounds[round].filter(game => !phase.groups || phase.groups.length === 1 ||
      (phase.groups[group] || phase.groups[0]).includes(game.home));
    const history = [...season.history];
    if (finished) history.push({ year: season.year, divisions: season.divisions });
    body.innerHTML = `<div class="season-next">
      <div class="season-campaign">${shieldMarkup(userClub, 'season-campaign-crest')}<div><strong>${escape(userClub.name)}</strong><small>Série ${userTier} · Temporada ${season.year}</small></div></div>
      ${retry ? '<button class="primary" id="seasonSave">Tentar salvar resultado</button>'
        : finished ? '<button class="primary" id="seasonNext">Iniciar próxima temporada</button>'
        : next ? `<div><small>${escape(next.phase)} · ${next.round}ª rodada</small><div class="season-versus">${identity(next.home)} <span>×</span> ${identity(next.away)}</div></div>
          <button class="primary" id="seasonPlay">Jogar partida</button>`
          : '<button class="primary" id="seasonSimulate">Simular até o próximo jogo</button>'}
    </div>
    <div class="season-filters solo-settings">
      <label>Divisão<select id="seasonTier">${DIVISIONS.map(value => option(value, `Série ${value}`, tier)).join('')}</select></label>
      ${groups.length > 1 ? `<label>Grupo da classificação<select id="seasonGroup">${groups.map((_, index) => option(index, tier === 'D' ? `Grupo A${index + 1}` : `Grupo ${['B', 'C'][index]}`, group)).join('')}</select></label>` : ''}
    </div>
    <div class="season-filters solo-settings season-campaign-settings">
      <label>Tempo por partida<select id="seasonDuration">${durationOptions(duration)}</select></label>
      <button class="secondary" type="button" id="seasonReset">Reiniciar campeonato</button>
    </div>
    <div class="season-detail">
      <section><h2>Classificação${groups.length > 1 ? ` · Grupo ${tier === 'D' ? `A${group + 1}` : ['B', 'C'][group]}` : ''}</h2>
        <div class="season-table-scroll"><table class="season-table"><thead><tr><th>Pos.</th><th>Clube</th><th>PTS</th><th>J</th><th>V</th><th>E</th><th>D</th><th>SG</th></tr></thead>
        <tbody>${rows.map((row, index) => `<tr ${row.id === season.clubId ? 'class="season-user"' : ''}><td>${index + 1}</td><th scope="row">${identity(row.id)}</th>
          <td><strong>${row.points}</strong></td><td>${row.played}</td><td>${row.wins}</td><td>${row.draws}</td><td>${row.losses}</td><td>${row.scored - row.conceded}</td></tr>`).join('')}</tbody></table></div></section>
      <section><h2>Calendário</h2>
        <div class="solo-settings season-filters"><label>Fase<select id="seasonPhase">${division.phases.map((item, index) => option(index, escape(item.name), phaseIndex)).join('')}</select></label>
        <label>Rodada<select id="seasonRound">${phase.rounds.map((_, index) => option(index, String(index + 1), round)).join('')}</select></label></div>
        <ul class="season-fixtures">${fixtures.map(game => `<li>${identity(game.home)}<strong>${game.score ? game.score.join(' × ') : '×'}</strong>${identity(game.away)}
          ${game.penaltyWinner ? `<small>${name(game.penaltyWinner)} venceu nos pênaltis simulados</small>` : ''}</li>`).join('') || '<li>Sem jogos para este grupo na rodada.</li>'}</ul></section>
    </div>
    ${history.length ? `<section class="season-history"><h2>Resultados das temporadas</h2>${history.reverse().map(summary =>
      `<details ${summary.year === season.year ? 'open' : ''}><summary>Temporada ${summary.year}</summary>
      <dl>${DIVISIONS.map(value => {
        const result = summary.divisions[value];
        return `<div><dt>Série ${value}</dt><dd>Campeão · ${name(result.champion)}</dd>
          ${result.up.length ? `<dd>Acesso · ${result.up.map(name).join(', ')}</dd>` : ''}
          ${result.down.length ? `<dd>Rebaixamento · ${result.down.map(name).join(', ')}</dd>` : ''}</div>`;
      }).join('')}</dl></details>`).join('')}</section>` : ''}`;
    const redraw = (id, update) => {
      const select = body.querySelector(id);
      if (!select) return;
      select.onchange = () => {
        update(select.value);
        renderSeason(body, season);
        body.querySelector(id)?.focus();
      };
    };
    redraw('#seasonTier', value => { selectedTier = value; selectedGroup = selectedPhase = selectedRound = undefined; });
    redraw('#seasonGroup', value => { selectedGroup = Number(value); });
    redraw('#seasonPhase', value => { selectedPhase = Number(value); selectedGroup = selectedRound = undefined; });
    redraw('#seasonRound', value => { selectedRound = Number(value); });
    body.querySelector('#seasonPlay')?.addEventListener('click', () =>
      play(club(next.home), club(next.away), { ...next, year: season.year, campaignId: season.campaignId }, season.clubId, season.difficulty, duration));
    body.querySelector('#seasonDuration').onchange = event => {
      const time = Number(event.currentTarget.value);
      if (SOLO_MATCH_TIMES.includes(time)) change(current => { current.durationSeconds = time; });
    };
    body.querySelector('#seasonReset').onclick = () => {
      if (!confirm('Reiniciar o campeonato? O progresso e o histórico desta campanha serão apagados deste aparelho.')) return;
      try {
        const current = read();
        if (current?.campaignId !== season.campaignId) { render(); return; }
        localStorage.removeItem(key());
        selectedTier = selectedGroup = selectedPhase = selectedRound = undefined;
        unsavedResult = null;
        notice = '';
        render();
      } catch {
        root.querySelector('#soloSeasonNotice').textContent = 'Não foi possível reiniciar o campeonato.';
      }
    };
    body.querySelector('#seasonSave')?.addEventListener('click', () => {
      record(unsavedResult.game, unsavedResult.score);
      render();
    });
    body.querySelector('#seasonSimulate')?.addEventListener('click', () => change(current => {
      while (!seasonFinished(current) && !nextSeasonGame(current)) playSeasonRound(current);
    }));
    body.querySelector('#seasonNext')?.addEventListener('click', () => change(current => {
      startNextSeason(current);
      selectedTier = selectedGroup = undefined;
    }));
  }

  return { render, record };
}
