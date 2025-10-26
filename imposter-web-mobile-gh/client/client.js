
const socket = io();

// UI elements
const auth = {
  nickname: document.getElementById('nickname'),
  createBtn: document.getElementById('createBtn'),
  roomInput: document.getElementById('roomInput'),
  joinBtn: document.getElementById('joinBtn')
};
const lobby = {
  section: document.getElementById('lobby'),
  roomId: document.getElementById('roomId'),
  status: document.getElementById('status'),
  players: document.getElementById('players'),
  copyBtn: document.getElementById('copyBtn'),
  maxRounds: document.getElementById('maxRounds'),
  category: document.getElementById('category'),
  saveConfig: document.getElementById('saveConfig'),
  startGame: document.getElementById('startGame')
};
const game = {
  section: document.getElementById('game'),
  roundNum: document.getElementById('roundNum'),
  roundMax: document.getElementById('roundMax'),
  categoryName: document.getElementById('categoryName'),
  yourWord: document.getElementById('yourWord'),
  imposterBadge: document.getElementById('imposterBadge'),
  toLobby: document.getElementById('toLobby'),
  // clue
  phaseClue: document.getElementById('phaseClue'),
  currentTurn: document.getElementById('currentTurn'),
  timer: document.getElementById('timer'),
  hintInput: document.getElementById('hintInput'),
  sendHint: document.getElementById('sendHint'),
  hints: document.getElementById('hints'),
  // vote
  phaseVote: document.getElementById('phaseVote'),
  timerVote: document.getElementById('timerVote'),
  voteGrid: document.getElementById('voteGrid'),
  // reveal
  phaseReveal: document.getElementById('phaseReveal'),
  revealBox: document.getElementById('revealBox'),
  nextRound: document.getElementById('nextRound')
};

let state = null;
let yourId = null;
let roomId = null;

function show(el){ el.classList.remove('hidden'); }
function hide(el){ el.classList.add('hidden'); }

// Auth actions
auth.createBtn.onclick = () => {
  socket.emit('createRoom', {name: auth.nickname.value || 'Player'});
};
auth.joinBtn.onclick = () => {
  socket.emit('joinRoom', {roomId: auth.roomInput.value, name: auth.nickname.value || 'Player'});
};

socket.on('joined', payload => {
  roomId = payload.roomId;
  yourId = payload.yourId;
  state = payload.state;
  hide(document.getElementById('auth'));
  show(lobby.section);
  updateLobby(state);
});

// Lobby
lobby.copyBtn.onclick = async () => {
  await navigator.clipboard.writeText(lobby.roomId.textContent);
  lobby.copyBtn.textContent = 'คัดลอกแล้ว';
  setTimeout(() => (lobby.copyBtn.textContent = 'คัดลอกรหัส'), 1200);
};
lobby.saveConfig.onclick = () => {
  socket.emit('setConfig', {
    roomId,
    maxRounds: parseInt(lobby.maxRounds.value,10),
    category: lobby.category.value || null
  });
};
lobby.startGame.onclick = () => {
  socket.emit('startGame', {roomId});
};

// Game
game.sendHint.onclick = () => {
  const txt = game.hintInput.value.trim();
  if (!txt) return;
  socket.emit('submitHint', {roomId, text: txt});
  game.hintInput.value = '';
};
game.nextRound.onclick = () => socket.emit('nextRound', {roomId});
game.toLobby.onclick = () => window.location.reload();

// Socket events
socket.on('roomState', s => {
  state = s;
  if (document.getElementById('lobby').classList.contains('hidden')) {
    updateGame(s);
  } else {
    updateLobby(s);
  }
});
socket.on('privateWord', ({word, isImposter, category, round}) => {
  hide(lobby.section);
  show(game.section);
  game.yourWord.textContent = word;
  game.imposterBadge.classList.toggle('hidden', !isImposter);
  game.categoryName.textContent = category;
  game.roundNum.textContent = round;
});
socket.on('turnChange', ({playerId, time}) => {
  startTimer(game.timer, time);
});
socket.on('phaseChange', ({phase, time}) => {
  if (phase === 'vote') {
    hide(game.phaseClue);
    show(game.phaseVote);
    startTimer(game.timerVote, time);
  }
});
socket.on('reveal', payload => {
  show(game.phaseReveal);
  hide(game.phaseVote);
  hide(game.phaseClue);
  const nameMap = new Map(state.players.map(p => [p.id, p.name]));
  const impName = nameMap.get(payload.imposterId);
  const elim = nameMap.get(payload.eliminated) || '—';
  const caught = payload.imposterCaught ? '✅ จับได้!' : '❌ จับพลาด';
  const lines = [
    `คำที่ถูกต้อง: <b>${payload.secretWord}</b>`,
    `Imposter คือ: <b>${impName}</b>`,
    `ผู้ถูกโหวตออก: <b>${elim}</b> (${caught})`,
    '<hr/>',
    '<b>คะแนน</b>',
    ...payload.scores.map(s => `${nameMap.get(s.id)}: ${s.score}`)
  ];
  game.revealBox.innerHTML = lines.join('<br/>');
});

socket.on('errorMessage', msg => alert(msg));

function updateLobby(s) {
  lobby.roomId.textContent = s.id;
  lobby.status.textContent = s.status;
  lobby.maxRounds.value = s.maxRounds || 5;
  lobby.category.value = s.category || '';
  lobby.startGame.disabled = (s.players.length < 3);
  // players
  lobby.players.innerHTML = '';
  s.players.forEach(p => {
    const li = document.createElement('li');
    li.textContent = `${p.name}${p.isSelf?' (ฉัน)':''} — คะแนน ${p.score}${p.isHost?' ⭐โฮสต์':''}${!p.connected?' (หลุด)': ''}`;
    lobby.players.appendChild(li);
  });
}

function updateGame(s) {
  game.roundMax.textContent = s.maxRounds;
  game.categoryName.textContent = s.category || '-';
  game.roundNum.textContent = s.round || 1;
  // players
  const nameMap = new Map(s.players.map(p => [p.id, p.name]));
  // current phase UI
  document.getElementById('phaseReveal').classList.toggle('hidden', s.status !== 'reveal');
  document.getElementById('phaseVote').classList.toggle('hidden', s.status !== 'vote');
  document.getElementById('phaseClue').classList.toggle('hidden', s.status !== 'clue');
  // hints list
  game.hints.innerHTML = '';
  (s.hints||[]).forEach(h => {
    const li = document.createElement('li');
    li.innerHTML = `<b>${nameMap.get(h.playerId)}</b>: ${escapeHtml(h.text)}`;
    game.hints.appendChild(li);
  });
  // current turn
  const cur = s.currentTurnPlayer;
  game.currentTurn.textContent = nameMap.get(cur) || '-';
  // voting grid
  game.voteGrid.innerHTML = '';
  s.players.forEach(p => {
    const btn = document.createElement('button');
    btn.className = 'player';
    btn.innerHTML = `<div><b>${p.name}</b></div>${p.isSelf?'<div class="me">คุณ</div>':''}`;
    btn.onclick = () => socket.emit('castVote', {roomId, targetId: p.id});
    game.voteGrid.appendChild(btn);
  });
  // your private word visibility (persist on refresh of state)
  if (s.youWord !== null) {
    game.yourWord.textContent = s.youWord;
    game.imposterBadge.classList.toggle('hidden', !s.youAreImposter);
  }
}

function startTimer(el, seconds) {
  const end = Date.now() + seconds*1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now())/1000));
    el.textContent = `⏱️ ${left}s`;
    if (left > 0) requestAnimationFrame(tick);
  };
  tick();
}

function escapeHtml(s) {
  return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
