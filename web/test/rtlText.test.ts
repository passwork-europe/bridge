// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it } from 'vitest';

import { keepSizesWhole, setLocale, t } from '@/i18n';

describe('sizes in a right-to-left sentence', () => {
  afterEach(async () => {
    await setLocale('en');
  });

  it('keep the digits before the unit: a left-to-right mark goes in front of a size, and of nothing else', () => {
    expect(keepSizesWhole('الحد 100 MB.')).toBe('الحد \u200e100 MB.');
    expect(keepSizesWhole('حتى 2.5 GB و 300KB')).toBe('حتى \u200e2.5 GB و \u200e300KB');
    expect(keepSizesWhole('AES-256-GCM, v1 100MBs, 12 Mbps')).toBe('AES-256-GCM, v1 100MBs, 12 Mbps');
  });

  it('are marked in Arabic only: the English text is the catalogue as it stands', async () => {
    expect(t('flows.receive.s4Text')).toBe('Text or a file up to 100 MB');
    await setLocale('ar');
    expect(t('flows.receive.s4Text')).toMatch(/\u200e100 MB$/);
  });
});
