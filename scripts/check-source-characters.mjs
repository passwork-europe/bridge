#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Fails when a text file of the repository holds a character that changes how code or text reads without showing: a
// bidirectional override, isolate or mark (the "Trojan Source" trick: a name with U+202E in it reads backwards), a
// zero-width space, a byte order mark, or a control character other than a tab, a line feed and a carriage return. A
// regular expression that needs one writes it as an escape (backslash, u, four digits), which the file shows as plain characters.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const hidden = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u;
const binary = /\.(png|jpe?g|webp|gif|ico|icns|pdf|woff2?|ttf|otf|xcassets|zip|gz|car|plist)$/i;
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { encoding: 'utf8' })
  .split('\0')
  .filter((file) => file !== '' && !binary.test(file));
const problems = [];
for (const file of files) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  if (text.includes('\0')) continue;
  text.split('\n').forEach((content, index) => {
    const found = hidden.exec(content);
    if (found) problems.push(`${file}:${String(index + 1)}: U+${found[0].codePointAt(0)?.toString(16).toUpperCase().padStart(4, '0') ?? '????'} (write it as an escape)`);
  });
}
if (problems.length > 0) {
  console.error(`Hidden characters in source files:\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`source characters ok (${String(files.length)} files)`);
