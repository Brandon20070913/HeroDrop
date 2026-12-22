import { getMoneyPercents } from './capeswapMoney';

/**
 * CapeSwap: the three short trust points at the top of the home page, in order. They are chips on
 * the news slider's first slide (or, with the slider switched off, a row in the hero).
 *
 * The numbers come from config/configMoney.js, so the words never promise more than the site
 * does. "No buyer fees" shows only while buyers really pay no CapeSwap fee.
 *
 * Words: text keys "HeroDrop.capeswapHero.point.<id>" in src/translations/en.json.
 *
 * @param {Object?} percents { buyerFee, sellerFee }. Defaults to config/configMoney.js
 * @returns {Array<{ id: string, icon: string, values: Object }>} the points to show
 */
export const heroTrustPoints = (percents = getMoneyPercents()) => [
  { id: 'guarantee', icon: 'guarantee', values: {} },
  ...(Number(percents.buyerFee) === 0
    ? [{ id: 'noBuyerFees', icon: 'noBuyerFees', values: {} }]
    : []),
  { id: 'freeToList', icon: 'freeToList', values: { sellerFee: percents.sellerFee } },
];
