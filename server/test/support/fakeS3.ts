// SPDX-License-Identifier: AGPL-3.0-only
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

/**
 * A small S3-compatible server for the tests: path-style buckets, PutObject, GetObject, DeleteObject, DeleteObjects,
 * CopyObject, HeadBucket and ListObjectsV2 with a delimiter. No signature is checked: it stands in for the
 * protocol, not for the access rules of a real bucket.
 */
export class FakeS3 {
  readonly objects = new Map<string, Buffer>();
  readonly requests: string[] = [];
  private server: Server | undefined;
  port = 0;

  get endpoint(): string {
    return `http://127.0.0.1:${String(this.port)}`;
  }

  async start(): Promise<void> {
    this.server = createServer((request, response) => {
      void this.handle(request, response);
    });
    await new Promise<void>((resolve) => this.server?.listen(0, '127.0.0.1', resolve));
    const address = this.server.address();
    this.port = address !== null && typeof address === 'object' ? address.port : 0;
  }

  async stop(): Promise<void> {
    await new Promise<void>((resolve) => this.server?.close(() => {
      resolve();
    }));
    this.server?.closeAllConnections();
  }

  private async body(request: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    return Buffer.concat(chunks);
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', this.endpoint);
    const [, bucket, ...rest] = url.pathname.split('/');
    const key = decodeURIComponent(rest.join('/'));
    const objectKey = `${bucket ?? ''}/${key}`;
    this.requests.push(`${request.method ?? ''} ${url.pathname}${url.search}`);
    const xml = (status: number, text: string): void => {
      response.writeHead(status, { 'content-type': 'application/xml' });
      response.end(`<?xml version="1.0" encoding="UTF-8"?>${text}`);
    };
    const missing = (): void => {
      xml(404, '<Error><Code>NoSuchKey</Code><Message>no such key</Message></Error>');
    };
    const method = request.method ?? 'GET';
    if (key === '' && method === 'HEAD') {
      response.writeHead(200);
      response.end();
      return;
    }
    if (key === '' && method === 'GET') {
      const prefix = `${bucket ?? ''}/${url.searchParams.get('prefix') ?? ''}`;
      const delimiter = url.searchParams.get('delimiter');
      const contents: string[] = [];
      const common = new Set<string>();
      for (const full of [...this.objects.keys()].sort()) {
        if (!full.startsWith(prefix)) continue;
        const tail = full.slice(prefix.length);
        const cut = delimiter === null ? -1 : tail.indexOf(delimiter);
        if (cut === -1) contents.push(full);
        else common.add(full.slice(`${bucket ?? ''}/`.length, prefix.length + cut + 1));
      }
      const now = new Date().toISOString();
      xml(
        200,
        `<ListBucketResult><Name>${bucket ?? ''}</Name><IsTruncated>false</IsTruncated>${contents.map((full) => `<Contents><Key>${full.slice((bucket ?? '').length + 1)}</Key><LastModified>${now}</LastModified></Contents>`).join('')}${[...common].map((p) => `<CommonPrefixes><Prefix>${p}</Prefix></CommonPrefixes>`).join('')}</ListBucketResult>`,
      );
      return;
    }
    if (key === '' && method === 'POST' && url.searchParams.has('delete')) {
      const text = (await this.body(request)).toString();
      for (const match of text.matchAll(/<Key>([^<]*)<\/Key>/g)) this.objects.delete(`${bucket ?? ''}/${match[1] ?? ''}`);
      xml(200, '<DeleteResult></DeleteResult>');
      return;
    }
    if (method === 'PUT') {
      const source = request.headers['x-amz-copy-source'];
      if (typeof source === 'string') {
        const copied = this.objects.get(decodeURIComponent(source).replace(/^\//, ''));
        if (!copied) {
          missing();
          return;
        }
        this.objects.set(objectKey, copied);
        xml(200, '<CopyObjectResult><ETag>"x"</ETag></CopyObjectResult>');
        return;
      }
      this.objects.set(objectKey, await this.body(request));
      response.writeHead(200, { etag: '"x"' });
      response.end();
      return;
    }
    if (method === 'GET') {
      const object = this.objects.get(objectKey);
      if (!object) {
        missing();
        return;
      }
      response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': object.length });
      response.end(object);
      return;
    }
    if (method === 'DELETE') {
      this.objects.delete(objectKey);
      response.writeHead(204);
      response.end();
      return;
    }
    xml(400, '<Error><Code>NotImplemented</Code></Error>');
  }
}
