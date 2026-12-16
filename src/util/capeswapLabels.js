/**
 * CapeSwap labels: what the browser needs to know about the switch.
 *
 * useCapeSwapLabels() is true while CAPESWAP_LABELS_ENABLED is on and the server's key works.
 * The server works the answer out and sends it with the first page.
 */
import { useSelector } from 'react-redux';

/**
 * React hook: are CapeSwap labels on?
 *
 * @returns {boolean}
 */
export const useCapeSwapLabels = () => useSelector(state => state?.capeswapLabels?.on === true);
