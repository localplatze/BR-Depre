const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export function newTicTacToe() {
  const turn = crypto.getRandomValues(new Uint8Array(1))[0] % 2 ? 'blue' : 'red';
  return { board: Array(9).fill(''), score: [0,0], turn, first: turn, phase: 'playing' };
}

export function playCell(state, team, index) {
  if (state.phase !== 'playing' || state.turn !== team || !Number.isInteger(index)
      || index < 0 || index > 8 || state.board[index]) return false;
  state.board[index] = team;
  const winningLine = lines.find(line => line.every(cell => state.board[cell] === team));
  if (winningLine || state.board.every(Boolean)) {
    state.phase = 'finished';
    if (winningLine) {
      state.score[team === 'blue' ? 0 : 1] = 1;
      state.winningLine = winningLine;
    }
  } else state.turn = team === 'blue' ? 'red' : 'blue';
  return true;
}

export function makeTicTacToeView(parent, onPick) {
  const stage = document.createElement('section');
  stage.className = 'penalty-stage tic-stage';
  stage.innerHTML = '<p class="tic-status" role="status"></p><div class="tic-board" aria-label="Tabuleiro de jogo da velha"></div>';
  const board = stage.querySelector('.tic-board');
  for (let i = 0; i < 9; i++) {
    const button = document.createElement('button');
    button.type = 'button';
    button.addEventListener('click', () => onPick(i));
    board.append(button);
  }
  parent.append(stage);
  return stage;
}

export function paintTicTacToe(stage, state, team, pending) {
  const mark = value => value ? value === state.first ? 'X' : 'O' : '';
  const text = state.phase === 'finished' ? 'Fim de jogo'
    : team === state.turn ? 'Sua vez · ' + mark(team)
      : 'Vez de ' + mark(state.turn);
  stage.querySelector('.tic-status').textContent = state.board.some(Boolean) ? text : (state.first === 'blue' ? 'Azul' : 'Vermelho') + ' sorteado para começar com X · ' + text;
  for (const [index, button] of [...stage.querySelectorAll('button')].entries()) {
    const value = mark(state.board[index]);
    button.textContent = value;
    button.disabled = state.phase !== 'playing' || team !== state.turn || Boolean(value) || pending;
    button.classList.toggle('winning', Boolean(state.winningLine?.includes(index)));
    button.dataset.mark = value;
    button.setAttribute('aria-label', 'Casa ' + (index + 1) + ': ' + (value || 'vazia'));
  }
}
