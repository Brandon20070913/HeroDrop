/**
 * CapeSwap seller reliability: read a build's switch in the browser.
 *
 * The server sends each build's on/off answer with the page (src/ducks/capeswapSellerReliability.duck.js).
 * Without it, the defaults in src/config/configSellerReliability.js count.
 */
import { useSelector } from 'react-redux';
import configSellerReliability from '../config/configSellerReliability';

const configDefault = id => {
  const build = configSellerReliability.builds.find(b => b.id === id);
  return !!build && build.enabled === true;
};

export const isReliabilityOnIn = (switches, id) =>
  switches && typeof switches === 'object' && id in switches
    ? switches[id] === true
    : configDefault(id);

/**
 * @param {string} id e.g. 'lateShipping'
 * @returns {boolean}
 */
export const useReliability = id => {
  const switches = useSelector(state => state?.capeswapSellerReliability?.switches);
  return isReliabilityOnIn(switches, id);
};
