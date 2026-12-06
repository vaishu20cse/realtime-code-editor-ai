import 'node:process';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './app.js';
import { connectStore } from './store.js';
import { attachRealtime } from './realtime.js';

const port = Number(process.env.PORT) || 3001;
const store = await connectStore();
const participants = new Map();
const app = createApp({ store, participants });
const clientDist = join(dirname(fileURLToPath(import.meta.url)), '../../client/dist');
if (existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(join(clientDist, 'index.html')));
}
const server = createServer(app);
attachRealtime(server, store, participants);
server.listen(port, '0.0.0.0', () => console.log(`API + WebSocket server listening on http://0.0.0.0:${port}`));
