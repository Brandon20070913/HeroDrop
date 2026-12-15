/**
 * CapeSwap "the new 12 features": read a feature's switch in the browser.
 *
 * The server sends each feature's on/off answer with the page (src/ducks/capeswapNew12.duck.js).
 * Without it, the defaults in src/config/configNew12.js count.
 */
import { useSelector } from 'react-redux';
import configNew12 from '../config/configNew12';

const configDefault = id => {
  const feature = configNew12.features.find(f => f.id === id);
  return !!feature && feature.enabled === true;
};

export const isNew12OnIn = (switches, id) =>
  switches && typeof switches === 'object' && id in switches
    ? switches[id] === true
    : configDefault(id);

/**
 * @param {Object} state the Redux state
 * @param {string} id e.g. 'shipsFrom'
 * @returns {boolean}
 */
export const isNew12OnInState = (state, id) => isNew12OnIn(state?.capeswapNew12?.switches, id);

/**
 * @param {string} id e.g. 'shipsFrom'
 * @returns {boolean}
 */
export const useNew12 = id => {
  const switches = useSelector(state => state?.capeswapNew12?.switches);
  return isNew12OnIn(switches, id);
};
