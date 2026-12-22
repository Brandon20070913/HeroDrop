import React, { useRef } from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render } from './testHelpers';

import { HEADER_ROOM, useHeaderRoom } from './capeswapHeaderRoom';

const Row = ({ isOn = true }) => {
  const ref = useRef(null);
  useHeaderRoom(ref, isOn);
  return <div ref={ref}>row</div>;
};
const room = () => document.documentElement.style.getPropertyValue(HEADER_ROOM);

describe('useHeaderRoom (RR-14)', () => {
  let height;
  let resize;
  const { ResizeObserver: original } = window;
  beforeEach(() => {
    height = 117;
    jest
      .spyOn(Element.prototype, 'getBoundingClientRect')
      .mockImplementation(() => ({ height, width: 0, top: 0, bottom: height, left: 0, right: 0 }));
    window.ResizeObserver = class {
      constructor(callback) {
        resize = callback;
      }
      observe() {}
      disconnect() {
        resize = null;
      }
    };
  });
  afterEach(() => {
    jest.restoreAllMocks();
    window.ResizeObserver = original;
  });

  it('writes the real height of the header block, and again when the row wraps', () => {
    const { unmount } = render(
      <header>
        <Row />
      </header>
    );
    expect(room()).toBe('117px');
    height = 163;
    resize();
    expect(room()).toBe('163px');
    unmount();
    expect(room()).toBe('');
  });

  it('leaves the page alone when the row is not in the header block', () => {
    render(
      <header>
        <Row isOn={false} />
      </header>
    );
    expect(room()).toBe('');
  });
});
