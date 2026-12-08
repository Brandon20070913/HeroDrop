import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

// While a menu is open and the mouse heads down into it, crossing another bar item on the way
// waits this long before that item's menu takes over (thousandths of a second)
const AIM_DELAY_MS = 150;
// How many recent mouse positions tell which way the mouse is going
const MOVES_KEPT = 6;

/**
 * Is the mouse heading down, toward the open panel? The panel lies under the whole bar, so any
 * clearly downward move leads into it, also a slanted one. A sideways sweep along the bar is not.
 *
 * @param {Array<{ x: number, y: number }>} moves recent mouse positions, the oldest first
 * @returns {boolean}
 */
export const isHeadingDown = moves => {
  if (!Array.isArray(moves) || moves.length < 2) {
    return false;
  }
  const first = moves[0];
  const last = moves[moves.length - 1];
  const dy = last.y - first.y;
  const dx = last.x - first.x;
  return dy >= 2 && dy * 4 >= Math.abs(dx);
};

/**
 * CapeSwap shop bar menus: when a menu opens and closes. One menu is open at most.
 *
 * - Mouse: a menu opens when the mouse rests on its bar item for openDelayMs, and closes
 *   closeDelayMs after the mouse leaves both the item and the panel (the panel is drawn inside
 *   the item's <li>, so the mouse on the panel is on the item). Moving to another bar item
 *   switches menus at once, except while the mouse is heading down into the open panel.
 * - Touch: the first tap on a bar item opens its menu instead of following the link; a second
 *   tap follows it.
 * - Keyboard: the Down arrow on a bar item opens its menu and moves to its first link. Esc
 *   closes it and goes back to the bar item. Tabbing out of the item and its panel closes it.
 * - A click or tap outside the bar, Esc, and going to another page close it.
 *
 * @param {Object} params
 * @param {number} params.openDelayMs
 * @param {number} params.closeDelayMs
 * @returns {Object} the open item's key, whether it should fade in, refs and event handlers
 */
export const useMegaMenu = ({ openDelayMs = 120, closeDelayMs = 200 } = {}) => {
  const [openKey, setOpenKey] = useState(null);
  const [animate, setAnimate] = useState(false);

  // The same as openKey, for the timers and the listeners
  const openKeyRef = useRef(null);
  const timers = useRef({ open: null, close: null, aim: null });
  const hoverKey = useRef(null);
  const moves = useRef([]);
  const pointerType = useRef(null);
  const focusFirstLink = useRef(false);
  const navRef = useRef(null);
  const panelRef = useRef(null);
  const itemElements = useRef({});

  const location = useLocation();
  const routeKey = `${location?.pathname || ''}${location?.search || ''}`;

  const clearTimer = name => {
    clearTimeout(timers.current[name]);
    timers.current[name] = null;
  };
  const clearTimers = () => ['open', 'close', 'aim'].forEach(clearTimer);

  const setOpen = key => {
    // Fade in only when coming from closed: switching menus shows the new one at once
    setAnimate(openKeyRef.current === null && key !== null);
    openKeyRef.current = key;
    setOpenKey(key);
  };

  const open = useCallback(key => {
    clearTimers();
    if (openKeyRef.current !== key) {
      setOpen(key);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(({ returnFocus = false } = {}) => {
    clearTimers();
    const key = openKeyRef.current;
    if (key === null) {
      return;
    }
    setOpen(null);
    if (returnFocus) {
      itemElements.current[key]?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scheduleClose = () => {
    clearTimer('close');
    timers.current.close = setTimeout(() => close(), closeDelayMs);
  };

  // ================ The bar item ================ //

  const onItemPointerEnter = (key, hasMenu) => e => {
    if (e.pointerType !== 'mouse') {
      return;
    }
    hoverKey.current = key;
    clearTimer('close');
    clearTimer('aim');
    const current = openKeyRef.current;
    if (current === key) {
      return;
    }
    if (current === null) {
      clearTimer('open');
      if (hasMenu) {
        timers.current.open = setTimeout(() => {
          if (hoverKey.current === key) {
            open(key);
          }
        }, openDelayMs);
      }
      return;
    }
    // Another menu is open: this item takes over at once (an item without a menu closes it),
    // unless the mouse is on its way down into the open panel
    const takeOver = () => (hasMenu ? open(key) : close());
    if (isHeadingDown(moves.current)) {
      timers.current.aim = setTimeout(() => {
        if (hoverKey.current === key) {
          takeOver();
        }
      }, AIM_DELAY_MS);
    } else {
      takeOver();
    }
  };

  const onItemPointerLeave = key => e => {
    if (e.pointerType !== 'mouse') {
      return;
    }
    if (hoverKey.current === key) {
      hoverKey.current = null;
    }
    clearTimer('open');
    if (openKeyRef.current !== null) {
      scheduleClose();
    }
  };

  const onItemPointerDown = e => {
    pointerType.current = e.pointerType;
  };

  const onItemClick = (key, hasMenu) => e => {
    const type = pointerType.current;
    pointerType.current = null;
    if (!hasMenu) {
      return;
    }
    const isTouch = type === 'touch' || type === 'pen';
    if (isTouch && openKeyRef.current !== key) {
      // The first tap opens the menu; its "Shop all" link (or a second tap) goes to the page
      e.preventDefault();
      open(key);
    } else {
      close();
    }
  };

  const onItemKeyDown = (key, hasMenu) => e => {
    if (e.key === 'ArrowDown' && hasMenu) {
      e.preventDefault();
      focusFirstLink.current = true;
      if (openKeyRef.current === key) {
        panelRef.current?.querySelector('a[href]')?.focus();
        focusFirstLink.current = false;
      } else {
        open(key);
      }
    }
  };

  // Tabbing out of the bar item and its panel closes the menu. A click on the panel's background
  // moves the focus nowhere (no relatedTarget) and keeps it open.
  const onItemBlur = key => e => {
    const next = e.relatedTarget;
    if (next && openKeyRef.current === key && !e.currentTarget.contains(next)) {
      close();
    }
  };

  // ================ The panel ================ //

  // Following a link in the panel closes it, also when the link is the page already open
  const onPanelClick = e => {
    if (e.target?.closest && e.target.closest('a[href]')) {
      close();
    }
  };

  const onNavPointerMove = e => {
    if (e.pointerType !== 'mouse') {
      return;
    }
    const list = moves.current;
    list.push({ x: e.clientX, y: e.clientY });
    if (list.length > MOVES_KEPT) {
      list.shift();
    }
  };

  // ================ While a menu is open ================ //

  // The Down arrow moves to the first link once the panel is drawn
  useEffect(() => {
    if (openKey !== null && focusFirstLink.current) {
      focusFirstLink.current = false;
      panelRef.current?.querySelector('a[href]')?.focus();
    }
  }, [openKey]);

  // Esc, and a click or tap outside the bar, close it
  useEffect(() => {
    if (openKey === null || typeof document === 'undefined') {
      return undefined;
    }
    const onPointerDown = e => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        close();
      }
    };
    const onKeyDown = e => {
      if (e.key === 'Escape') {
        const focusIsInBar = !!navRef.current?.contains(document.activeElement);
        close({ returnFocus: focusIsInBar });
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openKey, close]);

  // Another page closes it
  useEffect(() => {
    close();
  }, [routeKey, close]);

  // No timer outlives the bar
  useEffect(() => () => clearTimers(), []);

  return {
    openKey,
    animate,
    navRef,
    panelRef,
    navProps: { onPointerMove: onNavPointerMove },
    // For each bar item's <li>. The open panel is inside it, so the mouse on the panel is still
    // on the item.
    itemWrapperProps: (key, hasMenu) => ({
      onPointerEnter: onItemPointerEnter(key, hasMenu),
      onPointerLeave: onItemPointerLeave(key),
      onBlur: onItemBlur(key),
    }),
    // For the link of a bar item that has a menu
    itemProps: (key, hasMenu) => ({
      ref: el => {
        itemElements.current[key] = el;
      },
      onPointerDown: onItemPointerDown,
      onClick: onItemClick(key, hasMenu),
      onKeyDown: onItemKeyDown(key, hasMenu),
    }),
    panelProps: {
      ref: panelRef,
      onClick: onPanelClick,
    },
  };
};

export default useMegaMenu;
