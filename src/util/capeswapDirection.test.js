import { forwardSign, isRightToLeftElement, scrolledFromStart } from './capeswapDirection';

describe('capeswapDirection', () => {
  const row = direction => {
    const element = document.createElement('div');
    element.style.direction = direction;
    document.body.appendChild(element);
    return element;
  };

  it('goes forward to the right on a left-to-right row', () => {
    const element = row('ltr');
    expect(isRightToLeftElement(element)).toBe(false);
    expect(forwardSign(element)).toBe(1);
  });

  it('goes forward to the left on a right-to-left row', () => {
    const element = row('rtl');
    expect(isRightToLeftElement(element)).toBe(true);
    expect(forwardSign(element)).toBe(-1);
  });

  it('treats a missing row as left to right', () => {
    expect(forwardSign(null)).toBe(1);
  });

  it('counts how far the row has scrolled from its start, in either direction', () => {
    expect(scrolledFromStart({ scrollLeft: 120 })).toBe(120);
    expect(scrolledFromStart({ scrollLeft: -120 })).toBe(120);
    expect(scrolledFromStart(null)).toBe(0);
  });
});
