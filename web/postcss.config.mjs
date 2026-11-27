// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Hover only where a pointer can hover. On a touch screen WebKit leaves `:hover` on the element that was tapped until
 * the next tap, so a row or button stays tinted after it has done its work. Every rule with a `:hover` selector is
 * wrapped in `@media (hover: hover)` at build time; the pressed state (`:active`) is what a finger sees.
 */
const hoverOnlyWithAPointer = () => ({
  postcssPlugin: 'bridge-hover-only-with-a-pointer',
  Rule(rule, { AtRule }) {
    if (!rule.selector.includes(':hover')) return;
    for (let parent = rule.parent; parent && parent.type !== 'root'; parent = parent.parent) {
      if (parent.type === 'atrule' && parent.name === 'keyframes') return;
      if (parent.type === 'atrule' && parent.name === 'media' && /hover\s*:\s*hover/.test(parent.params)) return;
    }
    const hovering = rule.selectors.filter((selector) => selector.includes(':hover'));
    const others = rule.selectors.filter((selector) => !selector.includes(':hover'));
    const moved = rule.clone({ selectors: hovering });
    const media = new AtRule({ name: 'media', params: '(hover: hover)' });
    media.append(moved);
    rule.after(media);
    if (others.length > 0) rule.selectors = others;
    else rule.remove();
  },
});
hoverOnlyWithAPointer.postcss = true;
export default { plugins: [hoverOnlyWithAPointer()] };
