import express from 'express';
import cors from 'cors';
import { executeCode } from './executor.js';

const languages = [
  { id: 'python', name: 'Python', version: '3.x', extension: 'py' },
  { id: 'cpp', name: 'C++', version: 'C++17', extension: 'cpp' },
  { id: 'java', name: 'Java', version: '17+', extension: 'java' }
];

export function createApp({ store, participants = new Map(), debuggerUrl = process.env.DEBUGGER_URL || 'http://127.0.0.1:8001', executor = executeCode } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok', service: 'codecollab-api', database: store.kind, timestamp: new Date().toISOString() }));
  app.get('/api/languages', (_req, res) => res.json({ languages }));

  app.post('/api/rooms', async (req, res, next) => {
    try {
      const language = req.body.language || 'python';
      if (!languages.some((item) => item.id === language)) return res.status(400).json({ error: 'Unsupported language' });
      const room = await store.createRoom(req.body);
      res.status(201).json({ room });
    } catch (error) { next(error); }
  });

  app.get('/api/rooms/:roomId', async (req, res, next) => {
    try { const room = await store.getRoom(req.params.roomId); room ? res.json({ room }) : res.status(404).json({ error: 'Room not found' }); }
    catch (error) { next(error); }
  });

  app.patch('/api/rooms/:roomId', async (req, res, next) => {
    try { const room = await store.updateRoom(req.params.roomId, req.body); room ? res.json({ room }) : res.status(404).json({ error: 'Room not found' }); }
    catch (error) { next(error); }
  });

  app.delete('/api/rooms/:roomId', async (req, res, next) => {
    try { (await store.deleteRoom(req.params.roomId)) ? res.status(204).end() : res.status(404).json({ error: 'Room not found' }); }
    catch (error) { next(error); }
  });

  app.get('/api/rooms/:roomId/participants', (req, res) => {
    res.json({ participants: [...(participants.get(req.params.roomId)?.values() || [])] });
  });

  app.get('/api/rooms/:roomId/snapshots', async (req, res, next) => {
    try {
      if (!(await store.getRoom(req.params.roomId))) return res.status(404).json({ error: 'Room not found' });
      res.json({ snapshots: await store.listSnapshots(req.params.roomId) });
    } catch (error) { next(error); }
  });

  app.post('/api/rooms/:roomId/snapshots', async (req, res, next) => {
    try { const snapshot = await store.createSnapshot(req.params.roomId, req.body); snapshot ? res.status(201).json({ snapshot }) : res.status(404).json({ error: 'Room not found' }); }
    catch (error) { next(error); }
  });

  app.get('/api/rooms/:roomId/snapshots/:snapshotId', async (req, res, next) => {
    try { const snapshot = await store.getSnapshot(req.params.roomId, req.params.snapshotId); snapshot ? res.json({ snapshot }) : res.status(404).json({ error: 'Snapshot not found' }); }
    catch (error) { next(error); }
  });

  app.delete('/api/rooms/:roomId/snapshots/:snapshotId', async (req, res, next) => {
    try { (await store.deleteSnapshot(req.params.roomId, req.params.snapshotId)) ? res.status(204).end() : res.status(404).json({ error: 'Snapshot not found' }); }
    catch (error) { next(error); }
  });

  app.post('/api/execute', async (req, res, next) => {
    try { res.json(await executor(req.body)); } catch (error) { next(error); }
  });

  app.post('/api/debug', async (req, res, next) => {
    try {
      const response = await fetch(`${debuggerUrl}/analyze`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req.body), signal: AbortSignal.timeout(12_000)
      });
      const data = await response.json();
      if (!response.ok) return res.status(response.status).json(data);
      res.json(data);
    } catch (error) {
      error.status = 503;
      error.message = 'Debug assistant is temporarily unavailable';
      next(error);
    }
  });

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Endpoint not found' }));
  app.use((error, _req, res, _next) => {
    console.error(error);
    res.status(error.status || 500).json({ error: error.message || 'Internal server error' });
  });
  return app;
}
