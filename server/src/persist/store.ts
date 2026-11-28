// Snapshots keep rooms alive across Cloud Run restarts (in-memory state is lost when an instance stops).
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Storage } from '@google-cloud/storage';
import type { Room } from '@glitchquiz/shared';

export interface SnapshotStore {
  save(room: Room): Promise<void>;
  load(code: string): Promise<Room | null>;
  loadAll(): Promise<Room[]>;
  remove(code: string): Promise<void>;
}

const ROOM_TTL_MS = 12 * 3600_000;
// Codes come from clients; only allow the generated shape so they can't escape the directory/prefix.
const SAFE_CODE = /^[A-Z0-9]{1,10}$/;

export class FileStore implements SnapshotStore {
  constructor(private readonly dir: string) {}

  async save(room: Room): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const target = join(this.dir, `${room.code}.json`);
    const temp = `${target}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(room));
    await rename(temp, target);
  }

  async load(code: string): Promise<Room | null> {
    if (!SAFE_CODE.test(code)) return null;
    try {
      return JSON.parse(await readFile(join(this.dir, `${code}.json`), 'utf8')) as Room;
    } catch {
      return null;
    }
  }

  async loadAll(): Promise<Room[]> {
    let files: string[];
    try {
      files = await readdir(this.dir);
    } catch {
      return [];
    }
    const rooms = await Promise.all(files.filter((f) => f.endsWith('.json')).map((f) => this.load(f.slice(0, -5))));
    return rooms.filter((r): r is Room => r !== null);
  }

  async remove(code: string): Promise<void> {
    if (SAFE_CODE.test(code)) await rm(join(this.dir, `${code}.json`), { force: true });
  }
}

export class GcsStore implements SnapshotStore {
  private readonly bucket;
  constructor(bucketName: string) {
    this.bucket = new Storage().bucket(bucketName);
  }
  private file(code: string) {
    return this.bucket.file(`rooms/${code}.json`);
  }
  async save(room: Room): Promise<void> {
    await this.file(room.code).save(JSON.stringify(room), { contentType: 'application/json', resumable: false });
  }
  async load(code: string): Promise<Room | null> {
    if (!SAFE_CODE.test(code)) return null;
    try {
      const [data] = await this.file(code).download();
      return JSON.parse(data.toString('utf8')) as Room;
    } catch {
      return null;
    }
  }
  async loadAll(): Promise<Room[]> {
    const [files] = await this.bucket.getFiles({ prefix: 'rooms/' });
    const rooms = await Promise.all(files.map((f) => this.load(f.name.slice('rooms/'.length, -'.json'.length))));
    return rooms.filter((r): r is Room => r !== null);
  }
  async remove(code: string): Promise<void> {
    if (SAFE_CODE.test(code)) await this.file(code).delete({ ignoreNotFound: true });
  }
}

export function createSaver(store: SnapshotStore, delayMs = 500): { schedule(room: Room): void; flush(): Promise<void> } {
  const pending = new Map<string, { room: Room; timer: NodeJS.Timeout }>();
  const write = async (room: Room) => {
    try {
      await store.save(room);
    } catch (error) {
      // A failed snapshot must never break the live game; the next change retries.
      console.error(`snapshot ${room.code} failed:`, (error as Error).message);
    }
  };
  return {
    schedule(room) {
      clearTimeout(pending.get(room.code)?.timer);
      const timer = setTimeout(() => {
        pending.delete(room.code);
        void write(room);
      }, delayMs);
      pending.set(room.code, { room, timer });
    },
    async flush() {
      const rooms = [...pending.values()];
      pending.clear();
      for (const { timer } of rooms) clearTimeout(timer);
      await Promise.all(rooms.map(({ room }) => write(room)));
    },
  };
}

/** After a restart nobody is connected until they rejoin. */
export function restoreRoom(room: Room, now: number): Room {
  for (const player of room.players) {
    player.connected = false;
    player.lastSeen = now; // restart the away clock, or the host would be replaced on the first tick
  }
  return room;
}

export const isExpired = (room: Room, now: number) => now - room.lastActivity > ROOM_TTL_MS;
