#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Fails when a copyright line in the repository names a year other than the current one, or a range of years.
// The static files (README, docs, the apps' Info.plist setting) cannot update themselves: every January this check
// stops `npm run check` until they say the new year. Text the site or the apps render at run time takes the year from
// the clock instead and is not listed here.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const year = new Date().getFullYear();
// a licence text keeps the year of its own version (the AGPL says 2007), wherever the file sits
const skip = new Set(['LICENSE', 'CHANGELOG.md', 'package-lock.json']);
// the font's licence names its own authors and years and must stay as they wrote it
const skipped = (file) => skip.has(file) || skip.has(file.split('/').pop() ?? '') || file.startsWith('web/public/fonts/');
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter((file) => file !== '' && !skipped(file));
const line = /(?:©|\(c\))\s*(\d{4})(?:\s*[–-]\s*(\d{4}))?|Copyright\s+(?:\(c\)\s*)?(\d{4})(?:\s*[–-]\s*(\d{4}))?/gi;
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
    for (const match of content.matchAll(line)) {
      const from = match[1] ?? match[3];
      const to = match[2] ?? match[4];
      if (to !== undefined || from !== String(year)) {
        problems.push(`${file}:${String(index + 1)}: "${match[0]}" must read just the year ${String(year)}`);
      }
    }
  });
}
if (problems.length > 0) {
  console.error(`Copyright year is out of date (it is ${String(year)}):\n${problems.join('\n')}\nUpdate the year in these files; see internal/docs/RELEASING.md, "Every January".`);
  process.exit(1);
}
console.log(`copyright year ok (${String(year)})`);
