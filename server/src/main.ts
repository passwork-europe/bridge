// SPDX-License-Identifier: AGPL-3.0-only
import { buildApp } from './app.js';
import { loadConfig, type Config } from './config.js';
import { installLastResort } from './lastResort.js';
import { openStorage } from './storage/open.js';
import { scrubError } from './storage/unavailable.js';

/** A logged line with no MongoDB userinfo and no password, including when the settings themselves could not be read. */
function startupMessage(error: unknown, secrets: readonly string[]): string {
  const scrubbed = scrubError(error, secrets);
  return scrubbed instanceof Error ? scrubbed.message : 'unknown error';
}

let config: Config;
try {
  config = loadConfig();
} catch (error) {
  console.error('Bridge cannot read its settings:', startupMessage(error, []));
  process.exit(1);
}
const { store, blobs } = await openStorage(config).catch((error: unknown) => {
  console.error('Bridge cannot open its storage:', startupMessage(error, config.secrets));
  return process.exit(1);
});
const app = buildApp({ config, store, blobs, logger: true });
installLastResort(app.log, (code) => process.exit(code));
if (config.storage.kind === 'memory') app.log.warn('no BRIDGE_MONGO_URL: bridges and files are kept in memory, and a restart drops them');

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, 'shutting down');
  await app.close();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  // what expired while the server was off, and what no record names, goes before the first request
  await app.ready();
  await app.service.startup();
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(scrubError(error, config.secrets));
  process.exit(1);
}
