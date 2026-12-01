// SPDX-License-Identifier: AGPL-3.0-only
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { MongoStore } from '../src/storage/mongoStore.js';
import { S3Blobs } from '../src/storage/s3Blobs.js';
import { FakeS3 } from './support/fakeS3.js';
import { TestMongo, mongoAvailable, requireMongo } from './support/mongoServer.js';
import { describeStorage } from './support/storageSuite.js';

requireMongo();

const BUCKET = 'bridge-test';
const PREFIX = 'bridge/';

process.env.AWS_ACCESS_KEY_ID ??= 'test';
process.env.AWS_SECRET_ACCESS_KEY ??= 'test';

const s3 = (endpoint: string): S3Blobs => new S3Blobs({ bucket: BUCKET, prefix: PREFIX, region: 'us-east-1', endpoint, forcePathStyle: true });

describe('S3Blobs against an S3-compatible stand-in', () => {
  const fake = new FakeS3();
  beforeAll(async () => {
    await fake.start();
  });
  afterAll(async () => {
    await fake.stop();
  });

  it('puts, gets, deletes, moves, lists and deletes a prefix', async () => {
    const blobs = s3(fake.endpoint);
    await blobs.check();
    await blobs.put('bridges/aaa/files/m1/0', Buffer.from('one'));
    await blobs.put('bridges/aaa/files/m1/1', Buffer.from('two'));
    await blobs.put('bridges/bbb/uploads/u1/0', Buffer.from('three'));
    expect((await blobs.get('bridges/aaa/files/m1/1'))?.toString()).toBe('two');
    expect(await blobs.get('bridges/aaa/files/m1/9')).toBeUndefined();
    expect((await blobs.children('bridges/')).sort()).toEqual(['aaa', 'bbb']);
    await blobs.move('bridges/bbb/uploads/u1/0', 'bridges/bbb/files/m9/0');
    expect(await blobs.get('bridges/bbb/uploads/u1/0')).toBeUndefined();
    expect((await blobs.get('bridges/bbb/files/m9/0'))?.toString()).toBe('three');
    // moving again is not an error: it has been moved
    await blobs.move('bridges/bbb/uploads/u1/0', 'bridges/bbb/files/m9/0');
    await expect(blobs.move('bridges/bbb/uploads/u1/0', 'bridges/bbb/files/never/0')).rejects.toThrow();
    await blobs.delete('bridges/aaa/files/m1/0');
    expect(await blobs.get('bridges/aaa/files/m1/0')).toBeUndefined();
    await blobs.deletePrefix('bridges/aaa/');
    await blobs.deletePrefix('bridges/aaa/');
    expect([...fake.objects.keys()]).toEqual([`${BUCKET}/${PREFIX}bridges/bbb/files/m9/0`]);
    await blobs.close();
  });

  it('refuses keys that are not ids', async () => {
    const blobs = s3(fake.endpoint);
    await expect(blobs.put('../etc/passwd', Buffer.alloc(1))).rejects.toThrow('invalid blob key');
    await expect(blobs.get('bridges//x')).rejects.toThrow('invalid blob key');
    await blobs.close();
  });

  it('reports a bucket it cannot reach', async () => {
    const blobs = new S3Blobs({ bucket: BUCKET, prefix: '', region: 'us-east-1', endpoint: 'http://127.0.0.1:1', forcePathStyle: true });
    await expect(blobs.check()).rejects.toThrow();
    await blobs.close();
  });
});

// The integration run for S3: MongoDB for the records, an S3-compatible server for the chunks.
describe.skipIf(!mongoAvailable)('MongoDB and S3', () => {
  let mongo: TestMongo;
  const fake = new FakeS3();
  let counter = 0;
  beforeAll(async () => {
    mongo = await TestMongo.create();
    await fake.start();
  }, 60_000);
  afterAll(async () => {
    await mongo.destroy();
    await fake.stop();
  });

  describeStorage('MongoDB and S3', () => {
    counter += 1;
    const name = `s${String(counter)}`;
    return Promise.resolve({
      durable: true,
      async open() {
        const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
        await store.open();
        return { store, blobs: s3(fake.endpoint) };
      },
      objectKeys: () => Promise.resolve([...fake.objects.keys()].map((key) => key.slice(`${BUCKET}/${PREFIX}`.length)).sort()),
      dispose: async () => {
        await mongo.drop(name);
        fake.objects.clear();
      },
    });
  });
});
