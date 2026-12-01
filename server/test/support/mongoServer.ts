// SPDX-License-Identifier: AGPL-3.0-only
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { closeSync, mkdirSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { MongoClient } from 'mongodb';

export interface TestMongoOptions {
  /** Default true. False starts a standalone mongod, which Bridge must refuse. */
  readonly replSet?: boolean;
}

function detectMongo(): { available: boolean; version: string } {
  const probe = spawnSync('mongod', ['--version']);
  if (probe.status !== 0) return { available: false, version: '' };
  const version = probe.stdout.toString();
  const match = /v(\d+)\.(\d+)/.exec(version);
  if (!match) return { available: false, version: version.trim() };
  if (Number(match[1]) < 7) return { available: false, version: version.trim() };
  return { available: true, version: version.trim() };
}

const detected = detectMongo();
export const mongoAvailable: boolean = detected.available;
export const mongoVersion: string = detected.version;

/** In CI, MongoDB 7+ is required: a silent skip would hide a broken install. */
export function requireMongo(): void {
  if (mongoAvailable) return;
  if (process.env.CI === 'true' || process.env.CI === '1') {
    throw new Error(`mongod 7.0+ is required in CI; got: ${mongoVersion || 'none'}`);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address !== null && typeof address === 'object') resolve(address.port);
        else reject(new Error('no port'));
      });
    });
  });
}

/**
 * A MongoDB the test owns: one-node replica set, journal on, bound to 127.0.0.1. `stop` and `start` again keep the
 * data in `dir`. No password: the suite is about the records, and Compose's auth is checked by the image, not here.
 */
export class TestMongo {
  private child: ChildProcess | undefined;
  private constructor(
    readonly dir: string,
    readonly port: number,
    private readonly replSet: boolean,
  ) {}

  static async create(options: TestMongoOptions = {}): Promise<TestMongo> {
    requireMongo();
    const mongo = new TestMongo(mkdtempSync(join(tmpdir(), 'bridge-mongo-')), await freePort(), options.replSet !== false);
    await mongo.start();
    return mongo;
  }

  /** Direct enough for the driver to find the set. Standalone has no replicaSet option. */
  get url(): string {
    const base = `mongodb://127.0.0.1:${String(this.port)}/`;
    return this.replSet ? `${base}?replicaSet=rs0` : `${base}?directConnection=true`;
  }

  async start(): Promise<void> {
    mkdirSync(this.dir, { recursive: true });
    const log = openSync(join(this.dir, 'mongod.log'), 'a');
    const args = ['--bind_ip', '127.0.0.1', '--port', String(this.port), '--dbpath', this.dir, '--wiredTigerCacheSizeGB', '0.25', '--nounixsocket'];
    if (this.replSet) args.push('--replSet', 'rs0', '--oplogSize', '128');
    this.child = spawn('mongod', args, { stdio: ['ignore', log, log] });
    closeSync(log);
    this.child.on('error', () => undefined);
    let client = new MongoClient(`mongodb://127.0.0.1:${String(this.port)}/?directConnection=true`, { serverSelectionTimeoutMS: 500, connectTimeoutMS: 500 });
    try {
      try {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        try {
          await client.connect();
          await client.db('admin').command({ ping: 1 });
          break;
        } catch (error) {
          await client.close().catch(() => undefined);
          if (attempt === 199) throw error;
          client = new MongoClient(`mongodb://127.0.0.1:${String(this.port)}/?directConnection=true`, { serverSelectionTimeoutMS: 500, connectTimeoutMS: 500 });
          await delay(100);
        }
      }
      if (!this.replSet) return;
      const admin = client.db('admin');
      const hello = await admin.command({ hello: 1 });
      if (typeof hello.setName !== 'string') {
        await admin.command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${String(this.port)}` }] } });
      }
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const status = await admin.command({ hello: 1 });
        if (status.isWritablePrimary === true) return;
        await delay(100);
      }
      throw new Error('mongod did not become primary');
      } finally {
        await client.close().catch(() => undefined);
      }
    } catch (error) {
      await this.stop().catch(() => undefined);
      throw error;
    }
  }

  async stop(signal: NodeJS.Signals = 'SIGTERM'): Promise<void> {
    const child = this.child;
    if (child == null) return;
    if (child.exitCode !== null) {
      this.child = undefined;
      return;
    }
    await new Promise<void>((resolve) => {
      child.once('exit', () => {
        resolve();
      });
      child.kill(signal);
    });
    this.child = undefined;
  }

  async drop(database: string): Promise<void> {
    const client = new MongoClient(this.url, { serverSelectionTimeoutMS: 5_000 });
    await client.connect();
    try {
      await client.db(database).dropDatabase();
    } finally {
      await client.close();
    }
  }

  async destroy(): Promise<void> {
    await this.stop();
    rmSync(this.dir, { recursive: true, force: true });
  }
}
