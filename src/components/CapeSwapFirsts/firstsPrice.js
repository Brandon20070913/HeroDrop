import { formatMoney, formatMoneyShort } from '../../util/currency';
import { useEstimateFormatter } from '../../context/displayCurrencyContext';

/**
 * CapeSwap 20 Firsts: a price in a sentence, the way the rest of the site writes one. When the
 * visitor picked another currency in the header, it is an estimate in it, marked "approx.";
 * otherwise the marketplace's own price ("$235", or "$235.50").
 *
 * @param {Object} intl
 * @returns {Function} (money: Money) => string
 */
export const useFirstsPrice = intl => {
  const formatEstimate = useEstimateFormatter(intl);
  const approx = intl.formatMessage({ id: 'HeroDrop.currency.approx' });
  return money => {
    const estimate = formatEstimate(money);
    if (estimate) {
      return `${estimate} ${approx}`;
    }
    try {
      return formatMoneyShort(intl, money);
    } catch (e) {
      return formatMoney(intl, money);
    }
  };
};
