// SPDX-License-Identifier: AGPL-3.0-only
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useModalFocus } from '@/hooks/useModalFocus';
import { usePopoverPlacement } from '@/hooks/usePopoverPlacement';
import { useTipPlacement } from '@/hooks/useTipPlacement';
import { useT, type MessageKey } from '@/i18n';

import { CloseIcon, ShareIcon } from './Icons';
import tipStyles from './infoTip.module.css';
import styles from './popover.module.css';
import type { SharePopoverProps } from './SharePopover.types';

/** Why Share is off once a secret's views are all used. */
export const NO_VIEWS_LEFT: MessageKey = 'sharePopover.noViewsLeft';
/** Why Share is off once the other device has joined a chat. */
export const CHAT_JOINED: MessageKey = 'sharePopover.chatJoined';

/**
 * On a phone, in a window too short for a dropdown, and at every size of the framed app (iPhone Duo and iPad,
 * `html[data-frame]`), the panel is a sheet from the bottom of the screen (see popover.module.css).
 */
function isSheet(): boolean {
  if (document.documentElement.hasAttribute('data-frame')) return true;
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 599px), (max-height: 520px)').matches;
}

/**
 * Share as a dropdown: the button opens a small panel right under it with
 * Link, QR code, Code and Nearby; on phones the panel is an iOS sheet that
 * rises from the bottom of the screen and can be dragged down by its top to
 * close. Escape, a click outside or the close button shut it, and focus goes
 * back to the button.
 */
export function SharePopover({ children, buttonClassName, title, blocked = null }: SharePopoverProps): React.JSX.Element {
  // a panel open when the last view goes (a device just joined from it) stays until it is closed: it says who joined
  const [panelOpen, setPanelOpen] = useState(false);
  if (blocked !== null && !panelOpen) return <BlockedShare className={buttonClassName} reason={blocked} />;
  return (
    <OpenShare buttonClassName={buttonClassName} title={title} onOpenChange={setPanelOpen}>
      {children}
    </OpenShare>
  );
}

/**
 * Share when the link can let nobody else in: the same button, greyed out. It stays focusable so the reason can be
 * read — a small card above it on hover, on keyboard focus or on a tap (Escape or a tap elsewhere hides it).
 */
function BlockedShare({ className, reason }: { readonly className: string; readonly reason: MessageKey }): React.JSX.Element {
  const t = useT();
  const [tip, setTip] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const id = useId();
  // the card stays inside the pane or window that clips it, as every hint does
  useTipPlacement(card, tip);
  useEffect(() => {
    if (!tip) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setTip(false);
    };
    const onPointer = (event: PointerEvent): void => {
      if (event.target instanceof Node && wrap.current && !wrap.current.contains(event.target)) setTip(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [tip]);
  return (
    <div
      className={[styles.wrap, styles.blockedWrap].join(' ')}
      ref={wrap}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setTip(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') setTip(false);
      }}
    >
      <button
        type="button"
        className={[className, styles.blocked].join(' ')}
        aria-disabled="true"
        aria-describedby={id}
        onClick={() => {
          // a tap shows the reason; a tap elsewhere or Escape hides it
          setTip(true);
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) setTip(true);
        }}
        onBlur={() => {
          setTip(false);
        }}
        aria-label={t('common.share')}
        title={t('common.share')}
        data-testid="share"
      >
        <ShareIcon size={16} />
      </button>
      {/* always in the document for the screen reader (aria-describedby); shown to the eye on demand */}
      <span ref={card} id={id} role="tooltip" className={[tipStyles.tip, styles.blockedTip].join(' ')} hidden={!tip} data-testid="share-blocked-tip">
        {t(reason)}
      </span>
    </div>
  );
}

function OpenShare({ children, buttonClassName, title, onOpenChange }: Omit<SharePopoverProps, 'blocked'> & { readonly onOpenChange: (open: boolean) => void }): React.JSX.Element {
  const t = useT();
  const [open, setOpen] = useState(false);
  // a sheet dims the screen behind it and is a window of its own, as Settings is; a dropdown is not
  const [modal, setModal] = useState(false);
  useEffect(() => {
    onOpenChange(open);
  }, [open, onOpenChange]);
  const wrap = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();

  // How it was last closed: from inside (focus goes back to the button) or by a click elsewhere (focus stays there).
  const [closedFrom, setClosedFrom] = useState<'inside' | 'outside' | null>(null);
  // Dragging the sheet down by its top on a phone: where the finger started, how far it has gone, when it began.
  const drag = useRef<{ start: number; moved: number; at: number } | null>(null);

  // A sheet leaves the way it came, down, before it is gone; a dropdown, or a sheet already dragged away, just goes.
  const [leaving, setLeaving] = useState(false);
  const finish = useCallback((returnFocus: boolean) => {
    setClosedFrom(returnFocus ? 'inside' : 'outside');
    setOpen(false);
    setLeaving(false);
  }, []);
  const close = useCallback(
    (returnFocus = true) => {
      if (isSheet() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setClosedFrom(returnFocus ? 'inside' : 'outside');
        setLeaving(true);
        return;
      }
      finish(returnFocus);
    },
    [finish],
  );
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => {
      setOpen(false);
      setLeaving(false);
    }, 280);
    return () => {
      window.clearTimeout(timer);
    };
  }, [leaving]);

  const onDragStart = (event: React.PointerEvent<HTMLDivElement>): void => {
    const sheet = panel.current;
    if (!sheet || !isSheet() || (event.target instanceof Element && event.target.closest('button'))) return;
    drag.current = { start: event.clientY, moved: 0, at: performance.now() };
    event.currentTarget.setPointerCapture(event.pointerId);
    sheet.classList.remove(styles.settling ?? '');
    sheet.classList.add(styles.dragging ?? '');
  };
  const onDragMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const sheet = panel.current;
    if (!drag.current || !sheet) return;
    drag.current.moved = Math.max(0, event.clientY - drag.current.start);
    sheet.style.transform = `translateY(${String(drag.current.moved)}px)`;
  };
  const onDragEnd = (): void => {
    const sheet = panel.current;
    const gesture = drag.current;
    drag.current = null;
    if (!gesture || !sheet) return;
    sheet.classList.remove(styles.dragging ?? '');
    sheet.classList.add(styles.settling ?? '');
    const speed = gesture.moved / Math.max(1, performance.now() - gesture.at);
    // far enough, or flicked: the sheet slides away and closes; otherwise it springs back
    if (gesture.moved > 96 || (gesture.moved > 24 && speed > 0.5)) {
      sheet.style.transform = 'translateY(100%)';
      window.setTimeout(() => {
        finish(false);
      }, 260);
    } else {
      sheet.style.transform = '';
    }
  };

  useEffect(() => {
    if (!open && closedFrom === 'inside') button.current?.focus({ preventScroll: true });
  }, [open, closedFrom]);

  useEffect(() => {
    if (!open) return undefined;
    // focus the selected tab, or else the first control of the content
    const body = panel.current?.querySelector<HTMLElement>('[data-popover-body]');
    (body?.querySelector<HTMLElement>('[aria-selected="true"]') ?? body?.querySelector<HTMLElement>('button, a, input'))?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') close();
    };
    const onPointer = (event: PointerEvent): void => {
      if (event.target instanceof Node && wrap.current && !wrap.current.contains(event.target)) close(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close]);
  // as a dropdown it stays whole inside the window, wherever its button stands on its line. The hook leaves a sheet to the styles, so it
  // is asked whenever the panel is open: a sheet that its window has turned into a dropdown (the window was widened) is placed too
  usePopoverPlacement(panel, button, open);
  // as a sheet it holds the keyboard, as every window over the page does; a dropdown lets Tab go on down the page
  useModalFocus(panel, open && modal);
  // and the site's header behind the sheet is out of reach too: not pressed, not tabbed to
  useEffect(() => {
    if (!open || !modal) return undefined;
    const headers = Array.from(document.querySelectorAll<HTMLElement>('[data-site-header]'));
    for (const h of headers) h.setAttribute('inert', '');
    return () => {
      for (const h of headers) h.removeAttribute('inert');
    };
  }, [open, modal]);

  return (
    <div className={styles.wrap} ref={wrap}>
      <button
        ref={button}
        type="button"
        className={buttonClassName}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (open) close();
          else {
            setClosedFrom(null);
            setModal(isSheet());
            setOpen(true);
          }
        }}
        aria-label={t('common.share')}
        title={t('common.share')}
        data-testid="share"
      >
        <ShareIcon size={16} />
      </button>
      {open ? (
        <>
          <div
            className={[styles.backdrop, leaving ? styles.leaving : ''].join(' ')}
            aria-hidden="true"
            onClick={() => {
              close(false);
            }}
          />
          <div ref={panel} id={id} className={[styles.popover, leaving ? styles.leaving : ''].join(' ')} role="dialog" aria-modal={modal ? 'true' : undefined} aria-label={title} data-testid="share-popover">
            <div className={styles.headBox} onPointerDown={onDragStart} onPointerMove={onDragMove} onPointerUp={onDragEnd} onPointerCancel={onDragEnd}>
              <span className={styles.grabber} aria-hidden="true" />
              <div className={styles.head}>
                <p className={styles.title}>{title}</p>
                <button
                  type="button"
                  className={styles.close}
                  aria-label={t('common.close')}
                  onClick={() => {
                    close();
                  }}
                >
                  <CloseIcon size={16} />
                </button>
              </div>
            </div>
            <div className={styles.body} tabIndex={0} data-popover-body>
              {children(() => {
                close(false);
              })}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
