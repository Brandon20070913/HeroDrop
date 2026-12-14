/**
 * CapeSwap launch basics: what the browser needs to know about the switches.
 *
 * useLaunchBasic('usOnly') is true while Build 1 is on. The server works the answers out
 * (src/config/configLaunchBasics.js and the LAUNCH_<ID>_ENABLED settings) and sends them with
 * the first page, so a build that is off is never drawn at all.
 */
import { useSelector } from 'react-redux';
import configLaunchBasics from '../config/configLaunchBasics';

const configDefault = id => {
  const build = configLaunchBasics.builds.find(b => b.id === id);
  return !!build && build.enabled === true;
};

/**
 * @param {Object?} switches the server's answers, or null
 * @param {string} id
 * @returns {boolean}
 */
export const isLaunchBasicOnIn = (switches, id) =>
  switches && typeof switches === 'object' && id in switches
    ? switches[id] === true
    : configDefault(id);

/**
 * React hook: is this build on?
 *
 * @param {string} id a build id from configLaunchBasics.js
 * @returns {boolean}
 */
export const useLaunchBasic = id => {
  const switches = useSelector(state => state?.capeswapLaunchBasics?.switches);
  return isLaunchBasicOnIn(switches, id);
};

/**
 * React hook, Build 5: the first order process version that follows the new payout rules, or
 * null while Build 5 is off (or the server doesn't know the version yet).
 *
 * @returns {number|null}
 */
export const usePayoutFromVersion = () => {
  const on = useLaunchBasic('payoutAfterDelivery');
  const version = useSelector(state => state?.capeswapLaunchBasics?.settings?.payoutFromVersion);
  return on && Number.isInteger(version) && version > 0 ? version : null;
};
