// SPDX-License-Identifier: AGPL-3.0-only
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Keys (paths below `root`, with `/`) of every file under a directory. */
export function walkKeys(root: string): string[] {
  const keys: string[] = [];
  const visit = (dir: string): void => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) visit(path);
      else keys.push(relative(root, path).split('\\').join('/'));
    }
  };
  try {
    visit(root);
  } catch {
    return [];
  }
  return keys.sort();
}
