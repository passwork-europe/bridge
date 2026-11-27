// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The iPhone app never scrolls as a page (docs/checklists.md, "iPhone app"). The web view's own scrolling is off
 * (apps/apple WebController) and the document is fixed; what scrolls is `#root`, as tall as the part of the screen
 * that is visible. When the keyboard opens, the visual viewport gets shorter: `#root` follows it, so the field being
 * typed in stays above the keyboard and nothing slides under the status bar.
 *
 * The iPad app is given the same marks and the same fixed document: its web view is kept still too. The framed app
 * (lib/appFrame.ts) ends its frame above the keyboard by them; an iPad window as narrow as a phone, which has no frame,
 * is laid out as the phone is.
 */
export function followVisualViewport(doc: Document = document, win: Window = window): () => void {
  // an engine with no visual viewport (none the apps run in; a test's window): nothing to follow
  const vv = (win.visualViewport as VisualViewport | null | undefined) ?? null;
  if (vv === null) return () => undefined;
  const apply = (): void => {
    const style = doc.documentElement.style;
    style.setProperty('--app-h', `${String(Math.round(vv.height))}px`);
    style.setProperty('--app-top', `${String(Math.round(vv.offsetTop))}px`);
    // the keyboard is open when the visible part of the screen is clearly shorter than the window (the composer then rests on it)
    doc.documentElement.toggleAttribute('data-keyboard', win.innerHeight - vv.height > 120);
    // iOS pans the page to reveal a field; the page is fixed, so put it back
    if (win.scrollX !== 0 || win.scrollY !== 0) win.scrollTo(0, 0);
  };
  apply();
  vv.addEventListener('resize', apply);
  vv.addEventListener('scroll', apply);
  win.addEventListener('scroll', apply);
  return () => {
    vv.removeEventListener('resize', apply);
    vv.removeEventListener('scroll', apply);
    win.removeEventListener('scroll', apply);
  };
}
