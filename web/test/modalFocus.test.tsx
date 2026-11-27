// SPDX-License-Identifier: AGPL-3.0-only
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useModalFocus } from '@/hooks/useModalFocus';

interface WindowProps {
  readonly name: string;
  /** the window focuses its own first control, as most windows do */
  readonly chooses?: boolean;
  /** what the window passes as `take` */
  readonly take?: boolean;
  /** a window with nothing the Tab key stops on */
  readonly bare?: boolean;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}

/** A window over the page: a first button, things the Tab key must pass by, a field and Close. */
function Window({ name, chooses = true, take = true, bare = false, onClose, children }: WindowProps): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (chooses) first.current?.focus();
  }, [chooses]);
  useModalFocus(box, true, take);
  return (
    <div ref={box} role="dialog" aria-modal="true" aria-label={name}>
      {bare ? (
        <p>Nothing to press</p>
      ) : (
        <>
          <button ref={first} type="button">
            {name} first
          </button>
          <button type="button" disabled>
            {name} off
          </button>
          {/* a segment that is not the chosen one: the arrow keys reach it, Tab does not */}
          <button type="button" tabIndex={-1}>
            {name} segment
          </button>
          <input type="hidden" value="x" readOnly />
          <div hidden>
            <button type="button">{name} hidden</button>
          </div>
          {/* hidden by a style, as a rule for another width does it */}
          <div style={{ display: 'none' }}>
            <button type="button">{name} not drawn</button>
          </div>
          <button type="button" style={{ visibility: 'hidden' }}>
            {name} unseen
          </button>
          <input aria-label={`${name} field`} />
          {children}
          <button type="button" onClick={onClose}>
            {name} close
          </button>
        </>
      )}
    </div>
  );
}

/** A page with a button that opens the window, and the window with a button that opens a second one over it. */
function Page(props: Omit<WindowProps, 'name' | 'onClose' | 'children'> & { readonly keepOpener?: boolean }): React.JSX.Element {
  const { keepOpener = true, ...window } = props;
  const [open, setOpen] = useState(false);
  const [over, setOver] = useState(false);
  return (
    <>
      {keepOpener || !open ? (
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
        >
          Open
        </button>
      ) : null}
      <button type="button">Elsewhere</button>
      {open ? (
        <Window
          name="Under"
          {...window}
          onClose={() => {
            setOpen(false);
          }}
        >
          <button
            type="button"
            onClick={() => {
              setOver(true);
            }}
          >
            More
          </button>
        </Window>
      ) : null}
      {over ? (
        <Window
          name="Over"
          onClose={() => {
            setOver(false);
          }}
        />
      ) : null}
    </>
  );
}

const button = (name: string): HTMLElement => screen.getByRole('button', { name });

afterEach(() => {
  vi.useRealTimers();
});

describe('useModalFocus', () => {
  it('leaves the focus on the control the window chose', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    expect(button('Under first')).toHaveFocus();
    expect(screen.getByRole('dialog')).not.toHaveAttribute('data-holds-focus');
  });

  it('takes the focus itself when none of its controls has it, with no ring of its own', async () => {
    const user = userEvent.setup();
    render(<Page chooses={false} />);
    await user.click(button('Open'));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog).toHaveAttribute('data-holds-focus');
  });

  it('leaves the focus where it is when the window says so, and the first Tab brings it in', async () => {
    const user = userEvent.setup();
    render(<Page chooses={false} take={false} />);
    await user.click(button('Open'));
    expect(button('Open')).toHaveFocus();
    await user.tab();
    expect(button('Under first')).toHaveFocus();
  });

  it('Shift+Tab from the page behind brings the focus to the last control', async () => {
    const user = userEvent.setup();
    render(<Page chooses={false} take={false} />);
    await user.click(button('Open'));
    await user.tab({ shift: true });
    expect(button('Under close')).toHaveFocus();
  });

  it('Tab goes round inside the window, past what is off, hidden or out of the order', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    await user.tab();
    expect(screen.getByLabelText('Under field')).toHaveFocus();
    await user.tab();
    expect(button('More')).toHaveFocus();
    await user.tab();
    expect(button('Under close')).toHaveFocus();
    // from the last to the first
    await user.tab();
    expect(button('Under first')).toHaveFocus();
    // and back from the first to the last
    await user.tab({ shift: true });
    expect(button('Under close')).toHaveFocus();
    await user.tab({ shift: true });
    expect(button('More')).toHaveFocus();
  });

  it('Shift+Tab from the window itself goes to its last control', async () => {
    const user = userEvent.setup();
    render(<Page chooses={false} />);
    await user.click(button('Open'));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.tab({ shift: true });
    expect(button('Under close')).toHaveFocus();
  });

  it('a window with nothing to stop on keeps the focus itself', async () => {
    const user = userEvent.setup();
    render(<Page bare chooses={false} take={false} />);
    await user.click(button('Open'));
    expect(button('Open')).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('dialog')).toHaveFocus();
  });

  it('gives the focus back to the button that opened the window', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    await user.tab();
    await user.click(button('Under close'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button('Open')).toHaveFocus();
  });

  it('gives it back once more after the press that closed the window, when the browser has taken it away', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    vi.useFakeTimers();
    act(() => {
      button('Under close').click();
    });
    expect(button('Open')).toHaveFocus();
    // what a browser does at the end of a press on a place that takes no focus
    button('Open').blur();
    expect(document.body).toHaveFocus();
    act(() => {
      vi.runAllTimers();
    });
    expect(button('Open')).toHaveFocus();
  });

  it('does not take the focus from where the person put it meanwhile', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    vi.useFakeTimers();
    act(() => {
      button('Elsewhere').focus();
      button('Under close').click();
    });
    expect(button('Elsewhere')).toHaveFocus();
    act(() => {
      vi.runAllTimers();
    });
    expect(button('Elsewhere')).toHaveFocus();
  });

  it('gives nothing back when the button that opened the window is gone', async () => {
    const user = userEvent.setup();
    render(<Page keepOpener={false} />);
    await user.click(button('Open'));
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull();
    await user.click(button('Under close'));
    // the page has put a new button in its place: it is not the one that had the focus
    expect(button('Open')).not.toHaveFocus();
  });

  it('of two windows only the one on top holds the keyboard, and closing it gives the focus back into the one under it', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    await user.click(button('More'));
    expect(button('Over first')).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText('Over field')).toHaveFocus();
    await user.tab();
    expect(button('Over close')).toHaveFocus();
    await user.tab();
    // round inside the top window, not into the one under it
    expect(button('Over first')).toHaveFocus();
    await user.tab({ shift: true });
    expect(button('Over close')).toHaveFocus();
    await user.click(button('Over close'));
    expect(button('More')).toHaveFocus();
    // the window under it holds the keyboard again
    await user.tab();
    expect(button('Under close')).toHaveFocus();
    await user.tab();
    expect(button('Under first')).toHaveFocus();
  });

  it('a control hidden by a style is passed by, at the ends of the round too', async () => {
    const user = userEvent.setup();
    // the window's first and last controls are hidden by a style: the round's ends are the ones a person sees
    function Ends(): React.JSX.Element {
      const box = useRef<HTMLDivElement>(null);
      useModalFocus(box);
      return (
        <div ref={box} role="dialog" aria-modal="true" aria-label="Ends">
          <button type="button" style={{ display: 'none' }}>
            not drawn
          </button>
          <button type="button">one</button>
          <button type="button">two</button>
          <span style={{ visibility: 'hidden' }}>
            <button type="button">unseen</button>
          </span>
        </div>
      );
    }
    render(<Ends />);
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.tab();
    expect(button('one')).toHaveFocus();
    await user.tab();
    expect(button('two')).toHaveFocus();
    await user.tab();
    expect(button('one')).toHaveFocus();
    await user.tab({ shift: true });
    expect(button('two')).toHaveFocus();
  });

  it('asks the engine what is drawn where the engine can say', async () => {
    const user = userEvent.setup();
    const asked: unknown[] = [];
    // an engine with checkVisibility (every current one): here it says the window's Close is not drawn
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', {
      configurable: true,
      value(this: HTMLElement, options: unknown): boolean {
        asked.push(options);
        return this.textContent !== 'Under close';
      },
    });
    try {
      render(<Page />);
      await user.click(button('Open'));
      button('More').focus();
      // the round ends on the last control that is drawn
      await user.tab();
      expect(button('Under first')).toHaveFocus();
      await user.tab({ shift: true });
      expect(button('More')).toHaveFocus();
      // visibility counts, under both names of the option
      expect(asked[0]).toEqual({ visibilityProperty: true, checkVisibilityCSS: true });
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'checkVisibility');
    }
  });

  it('keeps the focus in a window that is mounted twice, as React does in development', async () => {
    const user = userEvent.setup();
    render(
      <StrictMode>
        <Page />
      </StrictMode>,
    );
    await user.click(button('Open'));
    expect(button('Under first')).toHaveFocus();
    // the first mount said goodbye and asked to give the focus back once more: that must not take it out of the window, which is open
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
    });
    expect(button('Under first')).toHaveFocus();
    await user.click(button('Under close'));
    expect(button('Open')).toHaveFocus();
  });

  it('leaves Tab alone when something else has handled it, or with a modifier', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(button('Open'));
    button('Under close').focus();
    const handled = (event: KeyboardEvent): void => {
      event.preventDefault();
    };
    button('Under close').addEventListener('keydown', handled);
    await user.tab();
    // the handler asked for nothing to happen, and nothing did
    expect(button('Under close')).toHaveFocus();
    button('Under close').removeEventListener('keydown', handled);
    // Control+Tab is the browser's own (the next tab): the window does not stop it
    const press = (init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true, ...init });
      button('Under close').dispatchEvent(event);
      return event;
    };
    expect(press({ ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press({ metaKey: true }).defaultPrevented).toBe(false);
    expect(press({ altKey: true }).defaultPrevented).toBe(false);
    expect(button('Under close')).toHaveFocus();
    // a plain Tab on the last control is the window's: round to the first
    expect(press({}).defaultPrevented).toBe(true);
    expect(button('Under first')).toHaveFocus();
  });
});
