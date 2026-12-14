// SPDX-License-Identifier: AGPL-3.0-only
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { platform } from '@platform';

interface PublicLinkProps {
  readonly to: string;
  readonly className?: string | undefined;
  readonly activeClass?: string | undefined;
  readonly children: ReactNode;
  readonly testId?: string;
  readonly label?: string;
  readonly onClick?: () => void;
}

/**
 * True when this document was served by the Bridge server, which injects one JSON-LD block.
 * MemoryRouter tests and the single-file preview have none, so navigation stays inside the app.
 */
function hasServerMetadata(): boolean {
  return typeof document !== 'undefined' && document.querySelector('script[data-bridge-jsonld]') !== null;
}

function reloadDocument(): boolean {
  switch (platform.router) {
    case 'path':
      return hasServerMetadata();
    case 'hash':
      return false;
    default: {
      const exhaustive: never = platform.router;
      return exhaustive;
    }
  }
}

/**
 * A public page. On the website, when the server has already sent page metadata, the click loads that
 * document again so the share tags match the page. Otherwise, and in the single-file preview, it stays
 * a route change inside the app. Bridge, connect, and the other tool screens do not use this.
 */
export function PublicLink({ to, className, activeClass, children, testId, label, onClick }: PublicLinkProps): React.JSX.Element {
  const { pathname } = useLocation();
  const path = to.split('?')[0] ?? to;
  const active = pathname === path;
  const classes = [className, active && activeClass !== undefined ? activeClass : ''].filter((part) => part !== '').join(' ');
  return (
    <Link to={to} reloadDocument={reloadDocument()} className={classes} aria-current={active ? 'page' : undefined} aria-label={label} data-testid={testId} onClick={onClick}>
      {children}
    </Link>
  );
}
