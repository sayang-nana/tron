import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT) || 3001;
const HALF_ARENA = 180;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

const ORB_COLORS = [0x00f3ff, 0x39ff14, 0xff00aa, 0xffaa00];

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let filePath = path.join(DIST_DIR, urlPath === '/' ? 'index.html' : urlPath);

  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404);
    res.end('Not found. Run "npm run build" first.');
    return;
  }

  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const wss = new WebSocketServer({ server, path: '/ws' });
const rooms = new Map();

function createOrb(id, x, y, z, color, value, isMega) {
  return { id, x, y, z, color, value, isMega };
}

function getOrCreateRoom(code) {
  const cleanCode = (code || 'GRID').toUpperCase().slice(0, 12);
  if (rooms.has(cleanCode)) return rooms.get(cleanCode);

  const room = {
    code: cleanCode,
    nextPlayerId: 1,
    nextOrbId: 1,
    players: new Map(), // id -> playerObj
    orbs: new Map(), // orbId -> orbObj
  };

  for (let i = 0; i < 110; i++) {
    const orb = spawnRandomOrb(room);
    room.orbs.set(orb.id, orb);
  }

  rooms.set(cleanCode, room);
  return room;
}

function spawnRandomOrb(room) {
  const x = (Math.random() * 2 - 1) * (HALF_ARENA - 10);
  const z = (Math.random() * 2 - 1) * (HALF_ARENA - 10);
  const color = ORB_COLORS[Math.floor(Math.random() * ORB_COLORS.length)];
  return createOrb(room.nextOrbId++, x, 0, z, color, 1, false);
}

function broadcast(room, msg, excludeWs = null) {
  const payload = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.ws !== excludeWs && p.ws.readyState === 1) {
      p.ws.send(payload);
    }
  }
}

wss.on('connection', (ws) => {
  let currentRoom = null;
  let currentPlayer = null;

  ws.on('message', (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.type === 'join') {
      currentRoom = getOrCreateRoom(data.room);
      const id = currentRoom.nextPlayerId++;
      currentPlayer = {
        ws,
        id,
        name: (data.name || `RUNNER-${id}`).slice(0, 14),
        colorIdx: Number(data.colorIdx) || 0,
        x: 0,
        y: 0,
        z: 0,
        angle: 0,
        isBoosting: false,
        stuntType: null,
        stuntDir: 1,
        stuntAngle: 0,
        grounded: true,
        maxTrailPoints: 24,
        trailPoints: [],
        alive: true,
        kills: 0,
      };
      currentRoom.players.set(id, currentPlayer);

      const otherPlayers = [];
      for (const p of currentRoom.players.values()) {
        if (p.id !== id) {
          const { ws: _ws, ...pub } = p;
          otherPlayers.push(pub);
        }
      }

      ws.send(
        JSON.stringify({
          type: 'welcome',
          playerId: id,
          room: currentRoom.code,
          players: otherPlayers,
          orbs: Array.from(currentRoom.orbs.values()),
        })
      );

      const { ws: _ws, ...pubSelf } = currentPlayer;
      broadcast(currentRoom, { type: 'player_join', player: pubSelf }, ws);
      return;
    }

    if (!currentRoom || !currentPlayer) return;

    if (data.type === 'state') {
      Object.assign(currentPlayer, {
        x: data.x,
        y: data.y,
        z: data.z,
        angle: data.angle,
        isBoosting: data.isBoosting,
        stuntType: data.stuntType,
        stuntDir: data.stuntDir,
        stuntAngle: data.stuntAngle,
        grounded: data.grounded,
        maxTrailPoints: data.maxTrailPoints,
        trailPoints: data.trailPoints || [],
        alive: data.alive,
        kills: data.kills,
      });

      broadcast(
        currentRoom,
        {
          type: 'player_state',
          id: currentPlayer.id,
          x: currentPlayer.x,
          y: currentPlayer.y,
          z: currentPlayer.z,
          angle: currentPlayer.angle,
          isBoosting: currentPlayer.isBoosting,
          stuntType: currentPlayer.stuntType,
          stuntDir: currentPlayer.stuntDir,
          stuntAngle: currentPlayer.stuntAngle,
          grounded: currentPlayer.grounded,
          maxTrailPoints: currentPlayer.maxTrailPoints,
          trailPoints: currentPlayer.trailPoints,
          alive: currentPlayer.alive,
          kills: currentPlayer.kills,
        },
        ws
      );
    } else if (data.type === 'orb_pickup') {
      const orb = currentRoom.orbs.get(data.orbId);
      if (!orb) return;
      currentRoom.orbs.delete(data.orbId);
      const added = [];
      if (!orb.isMega) {
        const replacement = spawnRandomOrb(currentRoom);
        currentRoom.orbs.set(replacement.id, replacement);
        added.push(replacement);
      }
      broadcast(currentRoom, {
        type: 'orb_sync',
        removedId: data.orbId,
        added,
      });
    } else if (data.type === 'derez') {
      if (!currentPlayer.alive) return;
      currentPlayer.alive = false;
      const killer = data.killerId ? currentRoom.players.get(data.killerId) : null;
      if (killer && killer.id !== currentPlayer.id) {
        killer.kills += 1;
      }

      const megaOrbs = [];
      const pts = currentPlayer.trailPoints || [];
      for (let i = 0; i < pts.length; i += 3) {
        const p = pts[i];
        const orb = createOrb(
          currentRoom.nextOrbId++,
          p.x,
          p.y,
          p.z,
          data.colorNum || 0x00f3ff,
          3,
          true
        );
        currentRoom.orbs.set(orb.id, orb);
        megaOrbs.push(orb);
      }

      broadcast(currentRoom, {
        type: 'derez',
        victimId: currentPlayer.id,
        killerId: killer ? killer.id : null,
        reason: data.reason || 'CRASH',
        megaOrbs,
      });
    } else if (data.type === 'respawn') {
      currentPlayer.alive = true;
      currentPlayer.maxTrailPoints = 24;
      currentPlayer.trailPoints = [];
      broadcast(
        currentRoom,
        { type: 'player_respawn', id: currentPlayer.id },
        ws
      );
    }
  });

  ws.on('close', () => {
    if (!currentRoom || !currentPlayer) return;
    currentRoom.players.delete(currentPlayer.id);
    broadcast(currentRoom, { type: 'player_leave', id: currentPlayer.id });
    if (currentRoom.players.size === 0) {
      rooms.delete(currentRoom.code);
    }
  });
});

server.listen(PORT, () => {
  console.log(`GRIDRUNNER multiplayer server listening on http://localhost:${PORT}`);
});
