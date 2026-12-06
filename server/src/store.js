import mongoose from 'mongoose';
import { nanoid } from 'nanoid';

const starterCode = {
  python: `def greet(name):\n    return f"Hello, {name}!"\n\n\nif __name__ == "__main__":\n    print(greet("CodeCollab"))\n`,
  cpp: `#include <iostream>\n#include <string>\nusing namespace std;\n\nint main() {\n    string name = "CodeCollab";\n    cout << "Hello, " << name << "!" << endl;\n    return 0;\n}\n`,
  java: `public class Main {\n    public static void main(String[] args) {\n        String name = "CodeCollab";\n        System.out.println("Hello, " + name + "!");\n    }\n}\n`
};

const now = () => new Date().toISOString();
const copy = (value) => (value ? JSON.parse(JSON.stringify(value)) : null);

export class MemoryStore {
  constructor() {
    this.rooms = new Map();
    this.snapshots = new Map();
    this.kind = 'memory';
  }

  async createRoom({ name = 'Untitled room', language = 'python', code } = {}) {
    const room = {
      roomId: nanoid(8), name: String(name).slice(0, 80), language,
      code: code ?? starterCode[language] ?? starterCode.python,
      revision: 0, createdAt: now(), updatedAt: now()
    };
    this.rooms.set(room.roomId, room);
    this.snapshots.set(room.roomId, []);
    return copy(room);
  }

  async getRoom(roomId) { return copy(this.rooms.get(roomId)); }

  async updateRoom(roomId, updates = {}) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const allowed = ['name', 'language', 'code'];
    for (const key of allowed) if (updates[key] !== undefined) room[key] = updates[key];
    room.revision += 1;
    room.updatedAt = now();
    return copy(room);
  }

  async deleteRoom(roomId) {
    const existed = this.rooms.delete(roomId);
    this.snapshots.delete(roomId);
    return existed;
  }

  async createSnapshot(roomId, { label, code, language, author = 'Anonymous' }) {
    const room = this.rooms.get(roomId);
    if (!room) return null;
    const snapshot = {
      snapshotId: nanoid(10), roomId,
      label: String(label || `Snapshot ${new Date().toLocaleTimeString()}`).slice(0, 80),
      code: code ?? room.code, language: language ?? room.language,
      author: String(author).slice(0, 60), createdAt: now()
    };
    const list = this.snapshots.get(roomId) || [];
    list.unshift(snapshot);
    this.snapshots.set(roomId, list.slice(0, 50));
    return copy(snapshot);
  }

  async listSnapshots(roomId) { return copy(this.snapshots.get(roomId) || []); }
  async getSnapshot(roomId, snapshotId) {
    return copy((this.snapshots.get(roomId) || []).find((item) => item.snapshotId === snapshotId));
  }
  async deleteSnapshot(roomId, snapshotId) {
    const list = this.snapshots.get(roomId) || [];
    const next = list.filter((item) => item.snapshotId !== snapshotId);
    this.snapshots.set(roomId, next);
    return next.length !== list.length;
  }
}

let Room;
let Snapshot;

function configureModels() {
  if (Room) return;
  const roomSchema = new mongoose.Schema({
    roomId: { type: String, unique: true, index: true },
    name: String, language: String, code: String, revision: { type: Number, default: 0 }
  }, { timestamps: true, versionKey: false });
  const snapshotSchema = new mongoose.Schema({
    snapshotId: { type: String, unique: true, index: true }, roomId: { type: String, index: true },
    label: String, code: String, language: String, author: String
  }, { timestamps: true, versionKey: false });
  Room = mongoose.model('Room', roomSchema);
  Snapshot = mongoose.model('Snapshot', snapshotSchema);
}

const normalize = (doc) => {
  if (!doc) return null;
  const item = doc.toObject ? doc.toObject() : doc;
  const { _id, ...data } = item;
  if (data.createdAt?.toISOString) data.createdAt = data.createdAt.toISOString();
  if (data.updatedAt?.toISOString) data.updatedAt = data.updatedAt.toISOString();
  return data;
};

export class MongoStore {
  constructor() { this.kind = 'mongodb'; configureModels(); }
  async createRoom({ name = 'Untitled room', language = 'python', code } = {}) {
    return normalize(await Room.create({ roomId: nanoid(8), name, language,
      code: code ?? starterCode[language] ?? starterCode.python, revision: 0 }));
  }
  async getRoom(roomId) { return normalize(await Room.findOne({ roomId }).lean()); }
  async updateRoom(roomId, updates = {}) {
    const allowed = Object.fromEntries(Object.entries(updates).filter(([k]) => ['name', 'language', 'code'].includes(k)));
    return normalize(await Room.findOneAndUpdate({ roomId }, { $set: allowed, $inc: { revision: 1 } }, { new: true }).lean());
  }
  async deleteRoom(roomId) {
    const result = await Room.deleteOne({ roomId });
    await Snapshot.deleteMany({ roomId });
    return result.deletedCount > 0;
  }
  async createSnapshot(roomId, data) {
    const room = await this.getRoom(roomId);
    if (!room) return null;
    return normalize(await Snapshot.create({ snapshotId: nanoid(10), roomId,
      label: data.label || `Snapshot ${new Date().toLocaleTimeString()}`,
      code: data.code ?? room.code, language: data.language ?? room.language, author: data.author || 'Anonymous' }));
  }
  async listSnapshots(roomId) { return (await Snapshot.find({ roomId }).sort({ createdAt: -1 }).limit(50).lean()).map(normalize); }
  async getSnapshot(roomId, snapshotId) { return normalize(await Snapshot.findOne({ roomId, snapshotId }).lean()); }
  async deleteSnapshot(roomId, snapshotId) { return (await Snapshot.deleteOne({ roomId, snapshotId })).deletedCount > 0; }
}

export async function connectStore(uri = process.env.MONGODB_URI) {
  if (!uri) {
    console.log('Database: in-memory mode (set MONGODB_URI for persistence)');
    return new MemoryStore();
  }
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 2500 });
    console.log('Database: MongoDB connected');
    return new MongoStore();
  } catch (error) {
    console.warn(`Database: MongoDB unavailable (${error.message}); using in-memory mode`);
    return new MemoryStore();
  }
}

export { starterCode };
