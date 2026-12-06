import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { MemoryStore } from '../src/store.js';

async function withFixture(run) {
  const store = new MemoryStore();
  const debugServer = createServer((req, res) => {
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ summary: 'Looks good.', issues: [], optimizations: [], explanation: 'Test response.', provider: 'test' }));
  });
  await new Promise((resolve) => debugServer.listen(0, '127.0.0.1', resolve));
  const port = debugServer.address().port;
  const executor = async () => ({ success: true, exitCode: 0, stdout: 'Hello\n', stderr: '', stage: 'run', durationMs: 4 });
  const app = createApp({ store, participants: new Map(), debuggerUrl: `http://127.0.0.1:${port}`, executor });
  try { await run(request(app)); } finally { await new Promise((resolve) => debugServer.close(resolve)); }
}

test('health and language metadata endpoints respond', async () => withFixture(async (api) => {
  const health = await api.get('/api/health').expect(200);
  assert.equal(health.body.status, 'ok');
  assert.equal(health.body.database, 'memory');
  const languages = await api.get('/api/languages').expect(200);
  assert.deepEqual(languages.body.languages.map((item) => item.id), ['python', 'cpp', 'java']);
}));

test('room lifecycle and participant endpoint', async () => withFixture(async (api) => {
  const created = await api.post('/api/rooms').send({ name: 'Pairing room', language: 'python' }).expect(201);
  const id = created.body.room.roomId;
  assert.equal(created.body.room.name, 'Pairing room');
  await api.get(`/api/rooms/${id}`).expect(200);
  const patched = await api.patch(`/api/rooms/${id}`).send({ name: 'Renamed' }).expect(200);
  assert.equal(patched.body.room.name, 'Renamed');
  const people = await api.get(`/api/rooms/${id}/participants`).expect(200);
  assert.deepEqual(people.body.participants, []);
  await api.delete(`/api/rooms/${id}`).expect(204);
  await api.get(`/api/rooms/${id}`).expect(404);
}));

test('snapshot lifecycle endpoints preserve code', async () => withFixture(async (api) => {
  const { body } = await api.post('/api/rooms').send({ language: 'cpp', code: 'int main() { return 0; }' }).expect(201);
  const roomId = body.room.roomId;
  const created = await api.post(`/api/rooms/${roomId}/snapshots`).send({ label: 'Working version', author: 'Test' }).expect(201);
  const snapshotId = created.body.snapshot.snapshotId;
  assert.match(created.body.snapshot.code, /main/);
  const list = await api.get(`/api/rooms/${roomId}/snapshots`).expect(200);
  assert.equal(list.body.snapshots.length, 1);
  await api.get(`/api/rooms/${roomId}/snapshots/${snapshotId}`).expect(200);
  await api.delete(`/api/rooms/${roomId}/snapshots/${snapshotId}`).expect(204);
  const empty = await api.get(`/api/rooms/${roomId}/snapshots`).expect(200);
  assert.equal(empty.body.snapshots.length, 0);
}));

test('execution and debugger proxy endpoints return normalized results', async () => withFixture(async (api) => {
  const execution = await api.post('/api/execute').send({ language: 'python', code: 'print("Hello")' }).expect(200);
  assert.equal(execution.body.stdout, 'Hello\n');
  const analysis = await api.post('/api/debug').send({ language: 'python', code: 'print("Hello")' }).expect(200);
  assert.equal(analysis.body.summary, 'Looks good.');
}));

test('invalid resources and API routes return JSON errors', async () => withFixture(async (api) => {
  await api.post('/api/rooms').send({ language: 'ruby' }).expect(400);
  await api.get('/api/rooms/missing').expect(404);
  const missing = await api.get('/api/not-real').expect(404);
  assert.equal(missing.body.error, 'Endpoint not found');
}));
