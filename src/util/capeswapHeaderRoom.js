import { useEffect } from 'react';

// The CSS variable every scroll offset under the header reads (styles/marketplaceDefaults.css)
export const HEADER_ROOM = '--hd-header-room';

/**
 * CapeSwap RR-14: how much room the header block takes at the top of the window.
 *
 * The block holds the dark header and the category row, and the row can wrap onto a second
 * line, so its height is measured, not assumed. It is measured again whenever the block changes
 * size. (The announcement bar is above the block and scrolls away, so it never counts.)
 * Without the block, or before the page runs in the browser, the variable keeps its own value:
 * the height of the header alone.
 *
 * @param {{ current: Element|null }} ref something drawn directly inside the header block
 * @param {boolean} isOn
 */
export const useHeaderRoom = (ref, isOn) => {
  useEffect(() => {
    const block = isOn ? ref.current?.parentElement : null;
    if (!block || typeof window === 'undefined') {
      return undefined;
    }
    const { style } = document.documentElement;
    let written = null;
    const measure = () => {
      const height = Math.round(block.getBoundingClientRect().height);
      if (height > 0) {
        written = `${height}px`;
        style.setProperty(HEADER_ROOM, written);
      }
    };
    measure();
    const observer =
      typeof window.ResizeObserver === 'function' ? new window.ResizeObserver(measure) : null;
    observer?.observe(block);
    return () => {
      observer?.disconnect();
      // The next page's own block may have written its height already
      if (style.getPropertyValue(HEADER_ROOM) === written) {
        style.removeProperty(HEADER_ROOM);
      }
    };
  }, [ref, isOn]);
};
