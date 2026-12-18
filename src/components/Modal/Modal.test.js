import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { closePopupStep, openPopupStep } from '../../util/capeswapModalHistory';

import Modal from './Modal';

const { screen, fireEvent, within } = testingLibrary;

// User friction #13: a tap on the dimmed page around a popup closes it
describe('Modal: a tap outside', () => {
  const widthBefore = window.innerWidth;
  const setWidth = width => {
    window.innerWidth = width;
  };
  afterEach(() => setWidth(widthBefore));

  const open = (children = <p>Hello</p>) => {
    const onClose = jest.fn();
    render(
      <Modal id="test" isOpen onClose={onClose} onManageDisableScrolling={() => {}}>
        {children}
      </Modal>
    );
    const layer =
      screen.getByText(/Hello|Name/).closest('[class*=scrollLayer]') ||
      screen.getByText(/Hello|Name/).parentElement.parentElement.parentElement;
    return { onClose, layer };
  };
  const tap = el => {
    fireEvent.mouseDown(el);
    fireEvent.click(el);
  };

  it('closes the popup from tablet width up', () => {
    setWidth(1024);
    const { onClose, layer } = open();
    tap(layer);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a tap inside the popup, or a press that started inside', () => {
    setWidth(1024);
    const { onClose, layer } = open();
    tap(screen.getByText('Hello'));
    fireEvent.mouseDown(screen.getByText('Hello'));
    fireEvent.click(layer);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('keeps a popup with fields open, so nothing typed is lost', () => {
    setWidth(1024);
    const { onClose, layer } = open(
      <label>
        Name
        <input type="text" />
      </label>
    );
    tap(layer);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('does nothing on a phone, where the popup fills the screen', () => {
    setWidth(375);
    const { onClose, layer } = open();
    tap(layer);
    expect(onClose).not.toHaveBeenCalled();
  });
});

// Screen readers and the keyboard: an open popup is a named dialog, Tab stays inside it,
// and focus goes back to what opened it.
describe('Modal: screen readers and the keyboard', () => {
  // jsdom draws nothing, so every element would count as hidden to the Tab key
  let rects;
  beforeEach(() => {
    rects = jest.spyOn(Element.prototype, 'getClientRects').mockImplementation(() => [{}]);
  });
  afterEach(() => rects.mockRestore());

  const Harness = ({ usePortal = true, title = <h2>Remove this card?</h2>, ariaLabel }) => {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open it
        </button>
        <Modal
          id="harness"
          isOpen={open}
          onClose={() => setOpen(false)}
          usePortal={usePortal}
          onManageDisableScrolling={() => {}}
          ariaLabel={ariaLabel}
        >
          {title}
          <button type="button">Keep it</button>
          <button type="button">Remove it</button>
        </Modal>
      </>
    );
  };

  const openFrom = props => {
    render(<Harness {...props} />, { withPortals: true });
    const opener = screen.getByRole('button', { name: 'Open it' });
    opener.focus();
    fireEvent.click(opener);
    return opener;
  };

  it('is a dialog named after its title, not a second "main" area of the page', () => {
    openFrom();
    const dialog = screen.getByRole('dialog', { name: 'Remove this card?' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
  });

  it('is named after the line styled as its title, not the box around it', () => {
    openFrom({
      title: (
        <div className="SearchFiltersMobile_modalHeadingWrapper__a1b2c">
          <span className="SearchFiltersMobile_modalHeading__d3e4f">Filter search</span>
          <button type="button">Reset all</button>
        </div>
      ),
    });
    expect(screen.getByRole('dialog', { name: 'Filter search' })).toBeInTheDocument();
  });

  it('takes the name it is given, or a plain one, when it has no title', () => {
    openFrom({ title: null, ariaLabel: 'Menu' });
    expect(screen.getByRole('dialog', { name: 'Menu' })).toBeInTheDocument();
  });

  it('has a plain name when it has no title and none is given', () => {
    openFrom({ title: null });
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-label', 'Modal.dialogLabel');
  });

  it('gives the close button one name, with no "navigation" area around it', () => {
    openFrom();
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Modal.close' });
    expect(close).not.toHaveAttribute('aria-expanded');
    expect(within(dialog).queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('moves focus into the popup, and back to the button that opened it on close', () => {
    const opener = openFrom();
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveFocus();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Modal.close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('keeps Tab and Shift+Tab going round inside the popup', () => {
    openFrom();
    const dialog = screen.getByRole('dialog');
    const close = within(dialog).getByRole('button', { name: 'Modal.close' });
    const keep = within(dialog).getByRole('button', { name: 'Keep it' });
    const remove = within(dialog).getByRole('button', { name: 'Remove it' });

    // In the middle, Tab is left to the browser
    keep.focus();
    expect(fireEvent.keyDown(keep, { key: 'Tab' })).toBe(true);

    // From the last stop, Tab goes back to the first (the close button)
    remove.focus();
    expect(fireEvent.keyDown(remove, { key: 'Tab' })).toBe(false);
    expect(close).toHaveFocus();

    // From the first stop, Shift+Tab goes to the last
    expect(fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })).toBe(false);
    expect(remove).toHaveFocus();

    // From the popup itself (where focus lands on open), Shift+Tab goes to the last too
    dialog.focus();
    fireEvent.keyDown(dialog, { key: 'Tab', shiftKey: true });
    expect(remove).toHaveFocus();
  });

  it('does the same when it opens in place, as the search filters do on a phone', () => {
    render(<Harness usePortal={false} />);
    // Closed in place, it is part of the page (the filters column on a computer)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const opener = screen.getByRole('button', { name: 'Open it' });
    opener.focus();
    fireEvent.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Remove this card?' });
    expect(dialog).toHaveFocus();

    const remove = within(dialog).getByRole('button', { name: 'Remove it' });
    remove.focus();
    fireEvent.keyDown(remove, { key: 'Tab' });
    expect(within(dialog).getByRole('button', { name: 'Modal.close' })).toHaveFocus();

    fireEvent.keyUp(document.body, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });
});

describe('popups that open through the page address', () => {
  const history = () => ({ push: jest.fn(), replace: jest.fn(), goBack: jest.fn() });

  it('take their own step back when they close, so Back does not open them again', () => {
    const h = history();
    openPopupStep(h, { state: { from: '/s' } }, '/l/x?mobilemenu=open', 'mobilemenu');
    expect(h.push).toHaveBeenCalledWith('/l/x?mobilemenu=open', {
      from: '/s',
      capeswapOpenedPopup: 'mobilemenu',
    });

    closePopupStep(
      h,
      { state: { from: '/s', capeswapOpenedPopup: 'mobilemenu' } },
      '/l/x',
      'mobilemenu'
    );
    expect(h.goBack).toHaveBeenCalledTimes(1);
    expect(h.push).toHaveBeenCalledTimes(1);
  });

  it('drop the address part without a new step for a page that came with the popup open', () => {
    const h = history();
    closePopupStep(h, { state: { from: '/s' } }, '/l/x', 'mobilemenu');
    expect(h.goBack).not.toHaveBeenCalled();
    expect(h.replace).toHaveBeenCalledWith('/l/x', { from: '/s' });
    expect(h.push).not.toHaveBeenCalled();
  });
});
