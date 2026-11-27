// SPDX-License-Identifier: AGPL-3.0-only
import { CreateBucketCommand, HeadBucketCommand, ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { afterAll, beforeAll, describe, it } from 'vitest';

import { MongoStore } from '../src/storage/mongoStore.js';
import { S3Blobs } from '../src/storage/s3Blobs.js';
import { TestMongo, mongoAvailable, requireMongo } from './support/mongoServer.js';
import { describeStorage } from './support/storageSuite.js';

requireMongo();

const endpoint = (process.env.MINIO_ENDPOINT ?? '').trim();
const run = mongoAvailable && endpoint !== '';

const bucket = 'bridge-minio';
const prefix = 'bridge/';
const region = 'us-east-1';

/**
 * MongoDB and a real MinIO (or another S3-compatible server). Skipped unless MINIO_ENDPOINT is set; CI starts MinIO and
 * exports it. Covers paging of DeleteObjects beyond one ListObjects page.
 */
describe.skipIf(!run)('MongoDB and MinIO', () => {
  let mongo: TestMongo;
  let counter = 0;

  beforeAll(async () => {
    process.env.AWS_ACCESS_KEY_ID ??= 'minioadmin';
    process.env.AWS_SECRET_ACCESS_KEY ??= 'minioadmin';
    mongo = await TestMongo.create();
    const client = new S3Client({
      region,
      endpoint,
      forcePathStyle: true,
      credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
    });
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    client.destroy();
    await new S3Blobs({ bucket, prefix, region, endpoint, forcePathStyle: true }).check();
  }, 60_000);

  afterAll(async () => {
    await mongo.destroy();
  });

  describeStorage('MongoDB and MinIO', () => {
    counter += 1;
    const name = `m${String(counter)}`;
    return Promise.resolve({
      durable: true,
      async open() {
        const store = new MongoStore({ url: mongo.url, username: undefined, password: undefined, database: name, tlsCaFile: undefined });
        await store.open();
        return { store, blobs: new S3Blobs({ bucket, prefix, region, endpoint, forcePathStyle: true }) };
      },
      async objectKeys() {
        const client = new S3Client({
          region,
          endpoint,
          forcePathStyle: true,
          credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID ?? 'minioadmin', secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY ?? 'minioadmin' },
        });
        const keys: string[] = [];
        let token: string | undefined;
        do {
          const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }));
          for (const object of page.Contents ?? []) if (object.Key !== undefined) keys.push(object.Key.slice(prefix.length));
          token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
        } while (token !== undefined);
        client.destroy();
        return keys.sort();
      },
      dispose: async () => {
        await mongo.drop(name);
        const blobs = new S3Blobs({ bucket, prefix, region, endpoint, forcePathStyle: true });
        await blobs.deletePrefix('bridges/');
        await blobs.delete('meta/install');
        await blobs.close();
      },
    });
  });

  it('deletes a prefix longer than one ListObjects page', async () => {
    const blobs = new S3Blobs({ bucket, prefix: `${prefix}wide/`, region, endpoint, forcePathStyle: true });
    for (let i = 0; i < 1200; i += 1) await blobs.put(`bridges/x/uploads/u/${String(i)}`, Buffer.from(String(i)));
    await blobs.deletePrefix('bridges/x/');
    await blobs.close();
  }, 120_000);
});
