import { Server } from 'socket.io';

const colors = ['#66e3c4', '#7aa2ff', '#ffb86b', '#c792ea', '#ff6b8a', '#80cbc4'];

export function attachRealtime(httpServer, store, participants) {
  const io = new Server(httpServer, { cors: { origin: true, credentials: true }, maxHttpBufferSize: 100_000 });

  const emitParticipants = (roomId) => {
    io.to(roomId).emit('participants:update', [...(participants.get(roomId)?.values() || [])]);
  };

  io.on('connection', (socket) => {
    socket.on('room:join', async ({ roomId, name }, callback = () => {}) => {
      const room = await store.getRoom(roomId);
      if (!room) return callback({ ok: false, error: 'Room not found' });
      socket.join(roomId);
      socket.data.roomId = roomId;
      const list = participants.get(roomId) || new Map();
      const member = { id: socket.id, name: String(name || 'Anonymous').slice(0, 40), color: colors[list.size % colors.length], line: 1, column: 1 };
      list.set(socket.id, member);
      participants.set(roomId, list);
      socket.emit('room:state', room);
      emitParticipants(roomId);
      socket.to(roomId).emit('presence:joined', member);
      callback({ ok: true, member });
    });

    socket.on('code:change', async ({ roomId, code }) => {
      if (socket.data.roomId !== roomId || typeof code !== 'string' || code.length > 50_000) return;
      const room = await store.updateRoom(roomId, { code });
      if (room) socket.to(roomId).emit('code:changed', { code: room.code, revision: room.revision, userId: socket.id });
    });

    socket.on('language:change', async ({ roomId, language }) => {
      if (socket.data.roomId !== roomId || !['python', 'cpp', 'java'].includes(language)) return;
      const room = await store.updateRoom(roomId, { language });
      if (room) socket.to(roomId).emit('language:changed', { language, userId: socket.id });
    });

    socket.on('cursor:move', ({ roomId, line, column }) => {
      if (socket.data.roomId !== roomId) return;
      const member = participants.get(roomId)?.get(socket.id);
      if (member) { member.line = Number(line) || 1; member.column = Number(column) || 1; }
      socket.to(roomId).emit('cursor:moved', { userId: socket.id, line, column });
    });

    socket.on('disconnect', () => {
      const roomId = socket.data.roomId;
      if (!roomId) return;
      const member = participants.get(roomId)?.get(socket.id);
      participants.get(roomId)?.delete(socket.id);
      if (participants.get(roomId)?.size === 0) participants.delete(roomId);
      emitParticipants(roomId);
      if (member) socket.to(roomId).emit('presence:left', member);
    });
  });
  return io;
}
