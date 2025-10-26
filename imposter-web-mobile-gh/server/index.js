
import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json());

// Serve static client for quick demo
app.use('/', express.static(path.join(__dirname, '../client')));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

const words = JSON.parse(fs.readFileSync(path.join(__dirname, 'words.json'), 'utf-8'));

// Room state
const rooms = new Map();
// roomId -> {
//   id, hostId, createdAt, status: 'lobby'|'clue'|'vote'|'reveal',
//   round, maxRounds, category, players: Map(socketId -> player),
//   turnOrder: [], currentTurnIndex, secretWord, imposterId, hints: [{playerId, text}], votes: Map(voterId -> targetId),
//   timers
// }

const MAX_HINT_TIME = 60; // seconds
const MAX_VOTE_TIME = 45; // seconds

function getRandom(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

function getRoomPublicState(room, forSocketId=null) {
  const players = Array.from(room.players.values()).map(p => ({
    id: p.id, name: p.name, score: p.score, isHost: room.hostId === p.id, isSelf: p.id === forSocketId, connected: p.connected
  }));
  return {
    id: room.id,
    status: room.status,
    round: room.round,
    maxRounds: room.maxRounds,
    category: room.category,
    players,
    turnOrder: room.turnOrder,
    currentTurnPlayer: room.turnOrder[room.currentTurnIndex] || null,
    hints: room.hints,
    votes: Array.from(room.votes.entries()),
    youAreImposter: forSocketId ? (room.imposterId === forSocketId) : false,
    youWord: forSocketId ? (room.imposterId === forSocketId ? '???' : (room.secretWord || null)) : null
  };
}

function resetRound(room) {
  room.status = 'lobby';
  room.round = 0;
  room.maxRounds = 5;
  room.category = null;
  room.turnOrder = [];
  room.currentTurnIndex = 0;
  room.secretWord = null;
  room.imposterId = null;
  room.hints = [];
  room.votes = new Map();
  clearTimers(room);
}

function clearTimers(room) {
  if (room.hintTimer) { clearTimeout(room.hintTimer); room.hintTimer = null; }
  if (room.voteTimer) { clearTimeout(room.voteTimer); room.voteTimer = null; }
}

io.on('connection', socket => {
  socket.on('createRoom', ({name}) => {
    const roomId = uuidv4().slice(0, 6).toUpperCase();
    const room = {
      id: roomId,
      hostId: socket.id,
      createdAt: Date.now(),
      status: 'lobby',
      round: 0,
      maxRounds: 5,
      category: null,
      players: new Map(),
      turnOrder: [],
      currentTurnIndex: 0,
      secretWord: null,
      imposterId: null,
      hints: [],
      votes: new Map()
    };
    rooms.set(roomId, room);
    // join as player
    joinRoomInternal(socket, roomId, name || 'Player');
  });

  socket.on('joinRoom', ({roomId, name}) => {
    roomId = (roomId || '').trim().toUpperCase();
    if (!rooms.has(roomId)) {
      socket.emit('errorMessage', 'Room not found');
      return;
    }
    joinRoomInternal(socket, roomId, name || 'Player');
  });

  function joinRoomInternal(socket, roomId, name) {
    const room = rooms.get(roomId);
    socket.join(roomId);

    room.players.set(socket.id, {
      id: socket.id,
      name,
      score: 0,
      connected: true
    });

    // If host disconnected earlier, maintain host; otherwise host is first player
    if (!room.hostId) room.hostId = socket.id;

    io.to(roomId).emit('roomState', getRoomPublicState(room));
    socket.emit('joined', {roomId, yourId: socket.id, state: getRoomPublicState(room, socket.id)});
  }

  socket.on('setConfig', ({roomId, maxRounds, category}) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (socket.id !== room.hostId) return;
    if (maxRounds) room.maxRounds = Math.max(1, Math.min(10, maxRounds));
    if (category && words[category]) room.category = category;
    io.to(roomId).emit('roomState', getRoomPublicState(room));
  });

  socket.on('startGame', ({roomId}) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (socket.id !== room.hostId) return;
    if (room.players.size < 3) { io.to(socket.id).emit('errorMessage', 'Need at least 3 players'); return; }
    startRound(roomId);
  });

  function startRound(roomId) {
    const room = rooms.get(roomId);
    if (!room) return;
    room.round += 1;
    room.status = 'clue';
    room.hints = [];
    room.votes = new Map();
    room.turnOrder = Array.from(room.players.keys());
    // shuffle turn order
    room.turnOrder.sort(() => Math.random() - 0.5);
    room.currentTurnIndex = 0;
    // pick category and word
    if (!room.category) {
      const cats = Object.keys(words);
      room.category = getRandom(cats);
    }
    const word = getRandom(words[room.category]);
    room.secretWord = word;
    // pick imposter
    room.imposterId = getRandom(room.turnOrder);

    // notify everyone their word (imposter sees ???)
    room.turnOrder.forEach(pid => {
      const isImposter = pid === room.imposterId;
      io.to(pid).emit('privateWord', {word: isImposter ? '???' : room.secretWord, isImposter, category: room.category, round: room.round});
    });
    tickHintTurn(room);
    io.to(roomId).emit('roomState', getRoomPublicState(room));
  }

  function tickHintTurn(room) {
    clearTimers(room);
    const roomId = room.id;
    const currentPlayer = room.turnOrder[room.currentTurnIndex];
    io.to(roomId).emit('turnChange', {playerId: currentPlayer, time: MAX_HINT_TIME});
    room.hintDeadline = Date.now() + MAX_HINT_TIME*1000;
    room.hintTimer = setTimeout(() => {
      // auto skip if no hint
      room.hints.push({playerId: currentPlayer, text: '(skip)'});
      advanceTurnOrVote(room);
    }, MAX_HINT_TIME*1000);
  }

  function advanceTurnOrVote(room) {
    room.currentTurnIndex += 1;
    if (room.currentTurnIndex >= room.turnOrder.length) {
      // move to vote
      room.status = 'vote';
      clearTimers(room);
      io.to(room.id).emit('phaseChange', {phase: 'vote', time: MAX_VOTE_TIME});
      room.voteDeadline = Date.now() + MAX_VOTE_TIME*1000;
      room.voteTimer = setTimeout(() => finishVoting(room), MAX_VOTE_TIME*1000);
      io.to(room.id).emit('roomState', getRoomPublicState(room));
    } else {
      tickHintTurn(room);
      io.to(room.id).emit('roomState', getRoomPublicState(room));
    }
  }

  socket.on('submitHint', ({roomId, text}) => {
    const room = rooms.get(roomId);
    if (!room || room.status !== 'clue') return;
    const currentPlayer = room.turnOrder[room.currentTurnIndex];
    if (socket.id !== currentPlayer) { socket.emit('errorMessage', 'Not your turn'); return; }
    const clean = (text || '').toString().slice(0, 80);
    room.hints.push({playerId: socket.id, text: clean});
    advanceTurnOrVote(room);
  });

  socket.on('castVote', ({roomId, targetId}) => {
    const room = rooms.get(roomId);
    if (!room || room.status !== 'vote') return;
    if (!room.players.has(targetId)) return;
    room.votes.set(socket.id, targetId);
    io.to(roomId).emit('roomState', getRoomPublicState(room));
    // if everyone voted, finish
    if (room.votes.size >= room.players.size) {
      finishVoting(room);
    }
  });

  function finishVoting(room) {
    clearTimers(room);
    room.status = 'reveal';
    // tally votes
    const tally = {};
    for (const t of room.votes.values()) {
      tally[t] = (tally[t] || 0) + 1;
    }
    // find max voted
    let max = -1, eliminated = null;
    for (const [pid, count] of Object.entries(tally)) {
      if (count > max) { max = count; eliminated = pid; }
    }
    const imposterCaught = eliminated === room.imposterId;
    // scoring
    if (imposterCaught) {
      for (const [pid, p] of room.players) {
        if (pid !== room.imposterId) p.score += 1;
      }
    } else {
      const imp = room.players.get(room.imposterId);
      if (imp) imp.score += 2;
    }
    io.to(room.id).emit('reveal', {
      imposterId: room.imposterId,
      secretWord: room.secretWord,
      votes: Array.from(room.votes.entries()),
      eliminated,
      imposterCaught,
      scores: Array.from(room.players.values()).map(p => ({id: p.id, score: p.score}))
    });
    io.to(room.id).emit('roomState', getRoomPublicState(room));
  }

  socket.on('nextRound', ({roomId}) => {
    const room = rooms.get(roomId);
    if (!room) return;
    if (socket.id !== room.hostId) return;
    if (room.round >= room.maxRounds) {
      // reset to lobby
      resetRound(room);
      io.to(room.id).emit('roomState', getRoomPublicState(room));
    } else {
      startRound(roomId);
    }
  });

  socket.on('setHost', ({roomId, newHostId}) => {
    const room = rooms.get(roomId);
    if (!room || socket.id !== room.hostId) return;
    if (room.players.has(newHostId)) {
      room.hostId = newHostId;
      io.to(room.id).emit('roomState', getRoomPublicState(room));
    }
  });

  socket.on('disconnect', () => {
    // mark player disconnected
    for (const room of rooms.values()) {
      if (room.players.has(socket.id)) {
        const p = room.players.get(socket.id);
        p.connected = false;
        // if host left, assign new host
        if (room.hostId === socket.id) {
          const next = Array.from(room.players.keys()).find(id => id !== socket.id && room.players.get(id).connected);
          room.hostId = next || null;
        }
        io.to(room.id).emit('roomState', getRoomPublicState(room));
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('Server running on http://localhost:' + PORT);
});
