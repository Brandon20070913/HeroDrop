import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../util/testHelpers';
import { closePopupStep, openPopupStep } from '../../util/capeswapModalHistory';

import Modal from './Modal';

const { screen, fireEvent } = testingLibrary;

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
