// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';

import { installMarkDraw } from '@/lib/markDraw';

function animationEnd(target: Element, animationName: string): void {
  const event = new Event('animationend', { bubbles: true });
  Object.defineProperty(event, 'animationName', { value: animationName });
  target.dispatchEvent(event);
}

describe('the Bridge mark drawing itself in', () => {
  let stop: (() => void) | null = null;
  afterEach(() => {
    stop?.();
    document.body.innerHTML = '';
  });

  it('plays once to the end however the pointer sweeps over it, and again only after it has finished', () => {
    stop = installMarkDraw();
    document.body.innerHTML = '<a href="/" id="host"><svg data-bridge-mark><g data-mark-top><path id="p"></path><path id="q"></path></g></svg><span id="label">Bridge</span></a><p id="away">x</p>';
    const host = document.getElementById('host') as HTMLElement;
    const mark = host.querySelector('svg') as SVGElement;
    const label = document.getElementById('label') as HTMLElement;
    const away = document.getElementById('away') as HTMLElement;

    label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: away }));
    expect(mark.hasAttribute('data-drawing')).toBe(true);
    // moving inside the link, leaving and coming back while it draws: nothing restarts
    mark.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: label }));
    label.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: away }));
    expect(mark.hasAttribute('data-drawing')).toBe(true);
    // one link finishing is not the end; the last one is
    animationEnd(document.getElementById('p') as Element, 'markDraw');
    expect(mark.hasAttribute('data-drawing')).toBe(true);
    animationEnd(document.getElementById('q') as Element, 'markDraw');
    expect(mark.hasAttribute('data-drawing')).toBe(false);
    // moving within the link after it finished does not start it again; entering anew does
    mark.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: label }));
    expect(mark.hasAttribute('data-drawing')).toBe(false);
    host.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, relatedTarget: away }));
    expect(mark.hasAttribute('data-drawing')).toBe(true);
  });

  it('starts on keyboard focus, not on the focus a click gives, never on a disabled button or an element without the mark', () => {
    stop = installMarkDraw();
    document.body.innerHTML = '<button id="on"><svg data-bridge-mark></svg></button><button id="off" disabled><svg data-bridge-mark></svg></button><a href="/" id="plain">x</a>';
    const on = document.getElementById('on') as HTMLButtonElement;
    const off = document.getElementById('off') as HTMLButtonElement;
    const native = Element.prototype.matches.bind(on);
    let keyboard = false;
    vi.spyOn(on, 'matches').mockImplementation((selector: string) => (selector === ':focus-visible' ? keyboard : native(selector)));
    // a click focuses the button too: no second drawing
    on.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(on.querySelector('svg')?.hasAttribute('data-drawing')).toBe(false);
    keyboard = true;
    on.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(on.querySelector('svg')?.hasAttribute('data-drawing')).toBe(true);
    off.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(off.querySelector('svg')?.hasAttribute('data-drawing')).toBe(false);
    document.getElementById('plain')?.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    animationEnd(document.body, 'markDraw');
    stop();
    stop = null;
    on.querySelector('svg')?.removeAttribute('data-drawing');
    on.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(on.querySelector('svg')?.hasAttribute('data-drawing')).toBe(false);
  });
});
