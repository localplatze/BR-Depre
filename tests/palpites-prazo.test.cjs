const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'palpites.html'), 'utf8');
function source(from, to) {
    const start = html.indexOf(from);
    const end = html.indexOf(to, start);
    assert.ok(start >= 0 && end > start, `Funções não encontradas: ${from}`);
    return html.slice(start, end);
}

function setup() {
    let now = Date.parse('2026-01-01T12:00:00Z');
    const elements = Object.fromEntries(['status-header', 'status-body', 'status-star-players-list'].map(id => [id, { innerHTML: '' }]));
    const context = {
        Date: class extends Date { static now() { return now; } },
        allMatches: [
            { timestamp: '2026-01-01T13:00:00Z', homeTeam: 'a', awayTeam: 'b', predictions: { me: { homeScore: 1, awayScore: 0 }, other: { homeScore: 7, awayScore: 6 } } },
            { timestamp: '2026-01-01T15:00:00Z', homeTeam: 'b', awayTeam: 'a', predictions: {} }
        ],
        roundFinishTimestamp: Date.parse('2026-01-01T11:00:00Z'),
        auth: { currentUser: { uid: 'me' } },
        allPlayers: { me: { name: 'Eu' }, other: { name: 'Outro' } },
        allTeams: { a: { abbr: 'A' }, b: { abbr: 'B' } },
        selectedRoundData: { starPlayers: { other: { athleteName: 'Segredo', teamName: 'B' } } },
        timerContainer: { innerHTML: '' }, saveBtn: { style: {} },
        countdownInterval: null, statusDialog: { showModal() {} },
        document: { getElementById: id => elements[id] },
        clearInterval() {}, setInterval() { return 1; }, renderMatches() {}, updateSaveButton() {},
        calculateMatchPoints() { return 0; },
    };
    vm.createContext(context);
    vm.runInContext(source('        function getManausTimestamp(', '        let selectedRoundData = null;'), context);
    vm.runInContext(source('        function startCountdown()', '        function renderMatches('), context);
    vm.runInContext(source('        function showStatusDialog()', '        function updateSaveButton()'), context);
    return { context, elements, setNow(value) { now = Date.parse(value); } };
}

test('usa o próximo jogo para o prazo mesmo se a data geral já passou', () => {
    const { context } = setup();
    context.startCountdown();
    assert.match(context.timerContainer.innerHTML, /1h 0m restantes/);
    assert.equal(context.saveBtn.style.display, '');
    assert.equal(context.isRoundStarted(), false);
});

test('oculta placares e artilheiros de terceiros antes do primeiro jogo', () => {
    const { context, elements } = setup();
    context.showStatusDialog();
    assert.doesNotMatch(elements['status-body'].innerHTML, /7×6/);
    assert.match(elements['status-body'].innerHTML, /Palpite oculto/);
    assert.doesNotMatch(elements['status-star-players-list'].innerHTML, /Segredo/);
});

test('libera a consulta no início e mantém jogos posteriores abertos', () => {
    const { context, elements, setNow } = setup();
    setNow('2026-01-01T13:00:00Z');
    assert.equal(context.isRoundStarted(), true);
    assert.equal(context.isMatchLocked(context.allMatches[0]), true);
    assert.equal(context.isMatchLocked(context.allMatches[1]), false);
    context.startCountdown();
    assert.match(context.timerContainer.innerHTML, /2h 0m restantes/);
    assert.equal(context.saveBtn.style.display, '');
    context.showStatusDialog();
    assert.match(elements['status-body'].innerHTML, /title="7×6"/);
});

test('sem horários válidos mantém palpites ocultos e não permite jogo sem prazo', () => {
    const { context } = setup();
    context.roundFinishTimestamp = 0;
    context.allMatches.forEach(match => { match.timestamp = null; });
    assert.equal(context.isRoundStarted(), false);
    assert.equal(context.isMatchLocked(context.allMatches[0]), true);
    context.startCountdown();
    assert.match(context.timerContainer.innerHTML, /Horário dos jogos indisponível/);
});

test('salva apenas jogos ainda abertos', async () => {
    const { context, setNow } = setup();
    setNow('2026-01-01T13:00:00Z');
    let written;
    Object.assign(context, {
        currentRoundKey: 'rodada', unsavedPredictions: { 0: { homeScore: '9', awayScore: '9' }, 1: { homeScore: '2', awayScore: '1' } },
        firebase: { database: { ServerValue: { TIMESTAMP: 123 } } },
        database: { ref: () => ({ update: async updates => { written = updates; } }) },
        clearDraft() {}, location: { reload() {} }, setTimeout() {},
    });
    context.saveBtn.classList = { add() {}, remove() {} };
    context.document.getElementById = () => null;
    vm.runInContext(source('        async function savePredictions(', '        function showWeddingTribute('), context);
    await context.savePredictions('me');
    assert.ok(written['/rounds/rodada/matches/1/predictions/me']);
    assert.equal(written['/rounds/rodada/matches/0/predictions/me'], undefined);
});
