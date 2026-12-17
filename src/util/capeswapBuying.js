/**
 * CapeSwap "best checkout, price check, offers, alerts": read a build's switch in the browser.
 *
 * The server sends each build's on/off answer with the page (src/ducks/capeswapBuying.duck.js).
 * Without it, every build is off.
 */
import { useSelector } from 'react-redux';

export const isBuyingOnIn = (switches, id) =>
  !!switches && typeof switches === 'object' && switches[id] === true;

/**
 * @param {Object} state the Redux state
 * @param {string} id e.g. 'checkoutFast'
 * @returns {boolean}
 */
export const isBuyingOnInState = (state, id) => isBuyingOnIn(state?.capeswapBuying?.switches, id);

/**
 * @param {string} id e.g. 'checkoutFast'
 * @returns {boolean}
 */
export const useBuying = id => {
  const switches = useSelector(state => state?.capeswapBuying?.switches);
  return isBuyingOnIn(switches, id);
};
