import { activateOnEnterOrSpace } from './keyboardActivate';

const keyEvent = (key, extra = {}) => ({ key, repeat: false, preventDefault: jest.fn(), ...extra });

describe('activateOnEnterOrSpace', () => {
  it('runs the handler on Enter and on Space, and stops the default action', () => {
    const handler = jest.fn();
    const onKeyDown = activateOnEnterOrSpace(handler);

    const enter = keyEvent('Enter');
    onKeyDown(enter);
    const space = keyEvent(' ');
    onKeyDown(space);
    const oldSpace = keyEvent('Spacebar');
    onKeyDown(oldSpace);

    expect(handler).toHaveBeenCalledTimes(3);
    expect(handler).toHaveBeenCalledWith(enter);
    expect(enter.preventDefault).toHaveBeenCalled();
    expect(space.preventDefault).toHaveBeenCalled();
  });

  it('leaves other keys alone, so Tab and typing keep working', () => {
    const handler = jest.fn();
    const onKeyDown = activateOnEnterOrSpace(handler);

    ['Tab', 'Escape', 'a', 'ArrowDown'].forEach(key => {
      const e = keyEvent(key);
      onKeyDown(e);
      expect(e.preventDefault).not.toHaveBeenCalled();
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('ignores the repeats of a held-down key', () => {
    const handler = jest.fn();
    const onKeyDown = activateOnEnterOrSpace(handler);

    onKeyDown(keyEvent('Enter'));
    const repeat = keyEvent('Enter', { repeat: true });
    onKeyDown(repeat);
    onKeyDown(keyEvent('Enter', { repeat: true }));

    expect(handler).toHaveBeenCalledTimes(1);
    // A repeated Space still must not scroll the page.
    expect(repeat.preventDefault).toHaveBeenCalled();
  });
});
