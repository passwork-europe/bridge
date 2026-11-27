// SPDX-License-Identifier: AGPL-3.0-only
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadBucketCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import { assertKey, type BlobStore } from './blobs.js';

export interface S3Settings {
  readonly bucket: string;
  /** Prepended to every key, without a leading slash: `bridge/` keeps Bridge to one corner of a shared bucket. */
  readonly prefix: string;
  readonly region: string;
  /** For a compatible store (MinIO, a platform's S3); unset for AWS. */
  readonly endpoint: string | undefined;
  readonly forcePathStyle: boolean;
  /** Set together, from `BRIDGE_S3_ACCESS_KEY_ID` and the secret or its file. Unset: the SDK's default chain. */
  readonly accessKeyId?: string;
  readonly secretAccessKey?: string;
}

const INSTALL_KEY = 'meta/install';

const missing = (error: unknown): boolean =>
  error instanceof S3ServiceException && (error.name === 'NoSuchKey' || error.name === 'NotFound' || error.$metadata.httpStatusCode === 404);

/**
 * Blobs in a bucket. Credentials come from the environment of the process or the platform's role (the SDK's default
 * chain), never from this code or the image. The bucket needs no versioning, and a lifecycle rule on the prefix that
 * expires objects a day after the longest bridge life is the backstop of the sweep (docs/self-hosting.md).
 */
export class S3Blobs implements BlobStore {
  private readonly client: S3Client;

  constructor(private readonly settings: S3Settings, client?: S3Client) {
    const credentials =
      settings.accessKeyId !== undefined && settings.secretAccessKey !== undefined
        ? { accessKeyId: settings.accessKeyId, secretAccessKey: settings.secretAccessKey }
        : undefined;
    this.client =
      client ??
      new S3Client({
        region: settings.region,
        ...(settings.endpoint === undefined ? {} : { endpoint: settings.endpoint }),
        forcePathStyle: settings.forcePathStyle,
        ...(credentials === undefined ? {} : { credentials }),
      });
  }

  private key(key: string): string {
    assertKey(key);
    return `${this.settings.prefix}${key}`;
  }

  async put(key: string, data: Buffer): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.settings.bucket, Key: this.key(key), Body: data, ContentType: 'application/octet-stream', ContentLength: data.length }));
  }

  async get(key: string): Promise<Buffer | undefined> {
    try {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.settings.bucket, Key: this.key(key) }));
      return Buffer.from(await (response.Body?.transformToByteArray() ?? Promise.resolve(new Uint8Array())));
    } catch (error) {
      if (missing(error)) return undefined;
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.settings.bucket, Key: this.key(key) }));
  }

  async deletePrefix(prefix: string): Promise<void> {
    const full = this.key(prefix);
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.settings.bucket, Prefix: full, ContinuationToken: token }));
      const keys = (page.Contents ?? []).flatMap((object) => (object.Key === undefined ? [] : [{ Key: object.Key }]));
      if (keys.length > 0) {
        const result = await this.client.send(new DeleteObjectsCommand({ Bucket: this.settings.bucket, Delete: { Objects: keys, Quiet: true } }));
        if ((result.Errors?.length ?? 0) > 0) throw new Error('the bucket refused to delete some objects');
      }
      token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
  }

  async move(from: string, to: string): Promise<void> {
    try {
      await this.client.send(new CopyObjectCommand({ Bucket: this.settings.bucket, CopySource: encodeURI(`${this.settings.bucket}/${this.key(from)}`), Key: this.key(to) }));
    } catch (error) {
      if (!missing(error)) throw error;
      // already moved: the target is there
      if ((await this.get(to)) === undefined) throw error;
      return;
    }
    await this.delete(from);
  }

  async children(prefix: string): Promise<string[]> {
    const full = this.key(prefix.endsWith('/') ? prefix : `${prefix}/`);
    const names: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.settings.bucket, Prefix: full, Delimiter: '/', ContinuationToken: token }));
      for (const common of page.CommonPrefixes ?? []) if (common.Prefix !== undefined) names.push(common.Prefix.slice(full.length).replace(/\/$/, ''));
      token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
    return names.filter((name) => name !== 'meta');
  }

  async newest(prefix: string): Promise<number | undefined> {
    const full = this.key(prefix);
    let latest: number | undefined;
    let token: string | undefined;
    do {
      const page = await this.client.send(new ListObjectsV2Command({ Bucket: this.settings.bucket, Prefix: full, ContinuationToken: token }));
      for (const object of page.Contents ?? []) {
        const time = object.LastModified?.getTime();
        if (time === undefined) continue;
        if (latest === undefined || time > latest) latest = time;
      }
      token = page.IsTruncated === true ? page.NextContinuationToken : undefined;
    } while (token !== undefined);
    return latest;
  }

  async getInstallId(): Promise<string | undefined> {
    const value = await this.get(INSTALL_KEY);
    return value?.toString('utf8');
  }

  async setInstallId(id: string): Promise<void> {
    await this.put(INSTALL_KEY, Buffer.from(id, 'utf8'));
  }

  async check(): Promise<void> {
    await this.client.send(new HeadBucketCommand({ Bucket: this.settings.bucket }));
  }

  close(): Promise<void> {
    this.client.destroy();
    return Promise.resolve();
  }
}
