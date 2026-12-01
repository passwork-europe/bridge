// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { useModalFocus } from '@/hooks/useModalFocus';
import { t, useT } from '@/i18n';
import { appServer, appShell, normalizeServer, setAppServer } from '@/lib/app';
import type { ThemeChoice } from '@/lib/storage';
import { useLatest } from '@/lib/useLatest';
import { useTheme } from '@/theme/useTheme';

import { Button } from './Button';
import { HowLink } from './HowBridgeWorks';
import { AppGlyph } from './AppIcons';
import { GearIcon, ShieldCheckLineIcon } from './Icons';
import { ScanButton } from './ScanButton';
import { LanguageList } from './LanguagePicker';
import styles from './Layout.module.css';
import { Segmented } from './LinkOptions';
import { QuickSendSettings } from './QuickSendSettings';
import { WindowPrivacySettings } from './WindowPrivacySettings';
import ui from './ui.module.css';

/** The Mac's Settings… menu item (⌘,) sends this to the page (apps/apple/Bridge/WebController.swift). */
export const OPEN_SETTINGS_EVENT = 'bridge:settings';

const themes = (): readonly { readonly value: ThemeChoice; readonly label: string }[] => [
  { value: 'auto', label: t('theme.system') },
  { value: 'light', label: t('theme.light') },
  { value: 'dark', label: t('theme.dark') },
];

/** `bridge.example.com` for `https://bridge.example.com`; a port or a plain `http:` stays visible. */
function label(origin: string): string {
  return origin.startsWith('https://') ? origin.slice('https://'.length) : origin;
}

/** The Shared tab's glyph, a list: three rows, each a dot and a line, drawn in the stroke of the tool glyphs beside it (the chat glyph is the tool's). */
function ChatsGlyph({ size }: { readonly size: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4.5 7h.01M4.5 12h.01M4.5 17h.01M9 7h10.5M9 12h10.5M9 17h10.5" strokeWidth="1.75" />
    </svg>
  );
}

/** The rail's three tools, named as the tiles name them. */
const RAIL = [
  { kind: 'password', label: 'homeKinds.passwordTitle' },
  { kind: 'chat', label: 'homeKinds.chatTitle' },
  { kind: 'receive', label: 'homePage.titleReceive' },
] as const;

/**
 * The native app's settings, where apps keep them: a Settings row — at the foot of the sidebar in a wide window, at
 * the foot of the first screen on a phone, a tablet or a narrow window; on the Mac also Settings… (⌘,). One sheet
 * with the appearance, the language, the app's own switches and the server the app talks to. Bridge is open source,
 * so a company can run its own server and point the app at it; the choice is
 * kept on this device, and changing it reloads the app (the API client is
 * built once).
 */
export function AppSettings(): React.JSX.Element | null {
  useT();
  const shell = appShell();
  const [open, setOpen] = useState(false);
  // the appearance is applied by this hook; on the site the footer's switch holds it, in the app this does
  useTheme();
  useEffect(() => {
    const show = (): void => {
      setOpen(true);
    };
    window.addEventListener(OPEN_SETTINGS_EVENT, show);
    return () => {
      window.removeEventListener(OPEN_SETTINGS_EVENT, show);
    };
  }, []);
  const location = useLocation();
  const navigate = useNavigate();
  if (shell === null) return null;
  const intent = location.pathname === '/' ? new URLSearchParams(location.search).get('do') : null;
  const first = location.pathname === '/' && intent === null;
  // the phone's bar stays on every screen of its tabs: the first screen and the Shared page (and the list of chats it replaced)
  const onShared = location.pathname === '/shared' || location.pathname === '/chats';
  const home = first || onShared;
  // the rail marks where you are; sending a file is the same tool as a password
  const current = intent === 'file' ? 'password' : intent;
  const openSettings = (): void => {
    setOpen(true);
  };
  // the Shared tab of the phone's bar is always there (an empty page says so kindly; a tab that comes and goes is worse): the links and chats this device made, and where the offline copy is offered, the chats it keeps (docs/specs/shared.md). The framed app's rail stays at six buttons (FRAME-RAIL-01: a seventh does not fit a phone on its side); there the quiet “Shared · N” line stands in its place
  const goShared = (): void => {
    void navigate('/shared');
  };
  return (
    <>
      {/* a Settings row: at the foot of the sidebar in a wide window, as Mac apps have it; under the first screen otherwise */}
      {/* on a phone the row also holds “Why it's safe”, on the right, in the same quiet grey */}
      <div className={styles.appFoot} data-home={home}>
        {/* Scan opens the shell's camera sheet, which the iPhone and iPad apps have and the Mac app has not (apps/apple, ScanMessages.swift) */}
        {home && shell.platform !== 'macos' ? <ScanButton className={styles.appFootScan} testId="app-scan-row" /> : null}
        {home ? (
          <button type="button" className={styles.appFootChats} aria-label={t('shared.title')} aria-current={onShared ? 'page' : undefined} data-haptic data-testid="app-shared-row" onClick={goShared}>
            <ChatsGlyph size={24} />
            <span className={styles.appFootText}>{t('shared.title')}</span>
          </button>
        ) : null}
        <button type="button" className={styles.appSidebarSettings} data-home={home} aria-haspopup="dialog" aria-label={t('settings.title')} onClick={openSettings} data-testid="app-settings-row">
          <GearIcon size={16} />
          <span className={styles.appFootText}>{t('settings.title')}</span>
        </button>
        {home ? (
          <HowLink className={styles.appFootHow} testId="app-how-row" label={t('settings.whySafe')}>
            <ShieldCheckLineIcon size={24} />
            <span className={styles.appFootText}>{t('settings.whySafe')}</span>
          </HowLink>
        ) : null}
      </div>
      {/* the framed iPhone and iPad app (a wide window, iPhone Duo at any width): the controls stand in a rail of two
          capsules beside the frame, in the system's strip on iPhone Duo (lib/appFrame.ts, Layout.module.css): the three
          tools, then Scan, Settings and Why it's safe, on every screen */}
      {shell.platform === 'macos' ? null : (
        <div className={styles.appRail} data-testid="app-rail">
          <div className={styles.appRailGroup}>
            {RAIL.map((item) => (
              <button
                key={item.kind}
                type="button"
                className={styles.appRailBtn}
                aria-label={t(item.label)}
                aria-current={current === item.kind ? 'page' : undefined}
                data-testid={`rail-${item.kind}`}
                onClick={() => {
                  void navigate(`/?do=${item.kind}`);
                }}
              >
                <AppGlyph kind={item.kind} size={24} />
              </button>
            ))}
          </div>
          <div className={styles.appRailGroup}>
            <ScanButton className={styles.appRailBtn} testId="rail-scan" />
            <button type="button" className={styles.appRailBtn} aria-label={t('settings.title')} aria-haspopup="dialog" data-testid="rail-settings" onClick={openSettings}>
              <GearIcon size={24} />
            </button>
            <HowLink className={styles.appRailBtn} testId="rail-how" label={t('settings.whySafe')}>
              <ShieldCheckLineIcon size={24} />
            </HowLink>
          </div>
        </div>
      )}
      {open ? (
        <SettingsDialog
          shipped={shell.server}
          onClose={() => {
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

function SettingsDialog({ shipped, onClose: dismiss }: { readonly shipped: string; readonly onClose: () => void }): React.JSX.Element {
  useT();
  // on a phone the sheet leaves the way it came, down, before it is gone
  const [leaving, setLeaving] = useState(false);
  const onClose = (): void => {
    const sheet = document.documentElement.dataset.app === 'ios' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 599px)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!sheet) {
      dismiss();
      return;
    }
    if (leaving) return;
    setLeaving(true);
    window.setTimeout(dismiss, 280);
  };
  const id = useId();
  const first = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLFormElement>(null);
  // a touch screen has no use for a focused control (no keyboard to drive it): the iPhone and iPad apps leave the focus alone
  const touchApp = document.documentElement.dataset.app === 'ios' || document.documentElement.dataset.app === 'ipados';
  const { choice, set } = useTheme();
  const current = appServer() ?? shipped;
  const [value, setValue] = useState(label(current));
  const [error, setError] = useState<string | null>(null);

  // the focus goes to the first control once, when the window opens, and stays where the person put it after a re-render
  // (a new language redraws the window)
  const close = useLatest(onClose);
  useEffect(() => {
    // preventScroll: the sheet is still below the screen while it slides up, and a plain focus() makes WebKit scroll the
    // page (or the sheet) to bring the control into view, which is the jump seen on opening.
    if (!touchApp) first.current?.querySelector<HTMLButtonElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
    const onKey = (event: globalThis.KeyboardEvent): void => {
      if (event.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [close, touchApp]);
  // Tab stays inside the window (with a keyboard on an iPad too: the first Tab brings the focus in), and the focus returns to
  // the button that opened it
  useModalFocus(box, true, !touchApp);

  const apply = (origin: string | null): void => {
    setAppServer(origin);
    window.location.reload();
  };

  /** Done: a changed server is saved (and the app reloads); otherwise the sheet just closes. */
  const done = (): void => {
    const origin = normalizeServer(value);
    if (origin === null) {
      setError(t('settings.serverInvalid'));
      return;
    }
    if (origin === current) {
      onClose();
      return;
    }
    apply(origin === shipped ? null : origin);
  };

  return (
    <div
      className={[ui.backdrop, leaving ? styles.settingsLeavingDim : ''].join(' ')}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className={[ui.modal, styles.settings, leaving ? styles.settingsLeaving : ''].join(' ')}
        onSubmit={(event) => {
          event.preventDefault();
          done();
        }}
        noValidate
        data-testid="settings-dialog"
      >
        {/* the window scrolls as a whole (Layout.module.css, form.settings): the title, the groups and Done are one column */}
        <div className={ui.modalBody}>
        <h2 id={`${id}-title`} className={ui.modalTitle}>
          {t('settings.title')}
        </h2>
        <div ref={first} className={styles.settingsGroup}>
          <Segmented label={t('settings.appearance')} options={themes()} value={choice} onChange={set} />
        </div>
        <LanguageList />
        <QuickSendSettings />
        <WindowPrivacySettings />
        <div className={styles.settingsGroup}>
          <label className={ui.fieldLabel} htmlFor={`${id}-server`}>
            {t('settings.server')}
          </label>
          <input
            id={`${id}-server`}
            className={[ui.textField, error === null ? '' : ui.textFieldInvalid].join(' ')}
            type="url"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
            aria-invalid={error !== null}
            aria-describedby={`${id}-hint`}
            placeholder={label(shipped)}
          />
          {error === null ? (
            <p id={`${id}-hint`} className={ui.fieldHint}>
              {t('settings.serverHint')}{' '}
              {current === shipped ? null : (
                <button
                  type="button"
                  className={styles.settingsReset}
                  onClick={() => {
                    apply(null);
                  }}
                >
                  {t('settings.serverReset', { server: label(shipped) })}
                </button>
              )}
            </p>
          ) : (
            <p id={`${id}-hint`} className={ui.fieldError} role="alert">
              {error}
            </p>
          )}
        </div>
        </div>
        <div className={ui.modalActions}>
          <Button type="submit" variant="primary" size="small">
            {t('common.done')}
          </Button>
        </div>
      </form>
    </div>
  );
}
