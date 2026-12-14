// SPDX-License-Identifier: AGPL-3.0-only
import { useEffect } from 'react';

import { useLocale } from '@/i18n';

export type PublicOgType = 'website' | 'article';

export interface PublicMetaOptions {
  readonly ogType: PublicOgType;
  /** Set only on the agents page. Absent means any markdown alternate is removed. */
  readonly markdownPath?: string;
  /** Embed has no public metadata. The hook still runs so the call stays unconditional. */
  readonly enabled?: boolean;
}

function setMeta(attr: 'name' | 'property', key: string, value: string): void {
  let tag = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attr, key);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', value);
}

function oneLink(rel: string, href: string, extra?: (link: HTMLLinkElement) => void): void {
  const all = [...document.head.querySelectorAll<HTMLLinkElement>(`link[rel="${rel}"]`)];
  const link = all[0] ?? document.createElement('link');
  if (!link.isConnected) {
    link.rel = rel;
    document.head.appendChild(link);
  }
  link.href = href;
  extra?.(link);
  for (const extraLink of all.slice(1)) extraLink.remove();
}

/** Drops every public-page tag. Does not write the current address, so a bridge URL never lands in them. */
export function clearPublicMeta(): void {
  for (const node of document.head.querySelectorAll('link[rel="canonical"], link[rel="alternate"][type="text/markdown"], meta[property="og:url"], script[type="application/ld+json"]')) {
    node.remove();
  }
}

/**
 * One set of share tags for a public page. A tag the server already wrote is updated, not copied.
 * Leaving the effect does not strip them: a public page that follows sets its own, and a bridge page clears them.
 */
export function usePublicMeta(path: string, title: string, description: string, options: PublicMetaOptions): void {
  useLocale();
  const ogType = options.ogType;
  const markdownPath = options.markdownPath;
  const enabled = options.enabled ?? true;
  useEffect(() => {
    if (!enabled) {
      clearPublicMeta();
      return;
    }
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', ogType);
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    const url = `${window.location.origin}${path}`;
    oneLink('canonical', url, (link) => {
      link.dataset.bridgeCanonical = '';
    });
    setMeta('property', 'og:url', url);
    if (markdownPath === undefined) {
      for (const node of document.head.querySelectorAll('link[rel="alternate"][type="text/markdown"]')) node.remove();
    } else {
      oneLink('alternate', `${window.location.origin}${markdownPath}`, (link) => {
        link.type = 'text/markdown';
        link.title = 'Markdown';
        link.dataset.bridgeAlternate = '';
      });
    }
  }, [description, enabled, markdownPath, ogType, path, title]);
}
