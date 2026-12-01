// SPDX-License-Identifier: AGPL-3.0-only
import { useNavigate } from 'react-router';

import { t, useT } from '@/i18n';
import { publicOrigin } from '@/lib/app';
import { bridgeLinkFrom, scanQr } from '@/lib/qrScan';

import { ScanQrIcon } from './Icons';
import { useToast } from './Toast';

/**
 * The Scan tab of the iPhone app's bar: opens the camera sheet of the shell, reads the QR code of a Bridge link shown on
 * another device and opens it on this server. A code of another server, or any other code, is refused with a note.
 */
export function ScanButton({ className, testId }: { readonly className?: string | undefined; readonly testId?: string }): React.JSX.Element {
  useT();
  const navigate = useNavigate();
  const toast = useToast();
  const scan = (): void => {
    scanQr().then(
      (text) => {
        const target = bridgeLinkFrom(text, publicOrigin());
        if (target === null) toast.error(t('scan.notBridge'));
        else void navigate(target);
      },
      (failure: unknown) => {
        const reason = failure instanceof Error ? failure.message : '';
        if (reason === 'denied') toast.error(t('scan.denied'));
        else if (reason !== 'cancelled') toast.error(t('scan.unavailable'));
      },
    );
  };
  return (
    <button type="button" className={className} aria-label={t('scan.title')} data-testid={testId} onClick={scan}>
      <ScanQrIcon size={24} />
    </button>
  );
}
