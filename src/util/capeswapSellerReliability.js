/**
 * CapeSwap seller reliability: read a build's switch in the browser.
 *
 * The server sends each build's on/off answer with the page (src/ducks/capeswapSellerReliability.duck.js).
 * Without it, the defaults in src/config/configSellerReliability.js count.
 */
import { useSelector } from 'react-redux';
import configSellerReliability from '../config/configSellerReliability';
import { firstsFetch } from './capeswapFirsts';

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

/**
 * Build 4: after a change in Settings succeeded, asks the server to email the member about it
 * ('password' or 'email'). Never waits and never fails the change.
 *
 * @param {Function} getState the store's
 * @param {'password'|'email'} kind
 */
export const tellAccountChanged = (getState, kind) => {
  try {
    const switches = getState?.()?.capeswapSellerReliability?.switches;
    if (isReliabilityOnIn(switches, 'accountEmails')) {
      firstsFetch('/api/capeswap/account-notice', { kind }).catch(() => null);
    }
  } catch (e) {
    // The change itself is done; the email is only a notice
  }
};
