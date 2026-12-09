import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { Server } from 'socket.io';
import { CONFIG } from '../../shared/config';
import { RoomManager } from './matchmaking/RoomManager';
import { registerHandlers } from './socket/handlers';

const PORT = Number(process.env.GAME_PORT) || Number(process.env.PORT) || 3001;
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true }, pingInterval: 5000, pingTimeout: 8000 });
const rm = new RoomManager(io);
registerHandlers(io, rm);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rm.rooms.size, players: [...rm.rooms.values()].reduce((n, r) => n + r.humans().length, 0) });
});

// Production: serve the built client.
const dist = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

let last = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  rm.tick(dt);
}, 1000 / CONFIG.tickRate);

server.listen(PORT, () => console.log(`INFECTED server on http://localhost:${PORT}`));
