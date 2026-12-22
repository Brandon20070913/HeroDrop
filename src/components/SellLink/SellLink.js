import React from 'react';

import { useSellLink } from '../../util/capeswapSellLink';
import NamedLink from '../NamedLink/NamedLink';

/**
 * CapeSwap: a link to start selling. Use it for every "Start selling" and "Sell" link, in place
 * of a NamedLink to the sell form. A member goes to the sell form, a visitor to the public Sell
 * page, and a visitor on the Sell page to sign up (util/capeswapSellLink.js).
 *
 * @component
 * @param {Object} props the same as NamedLink's (className, id, title, ariaLabel, children, ...),
 *   without the page: this component picks it
 * @returns {JSX.Element}
 */
const SellLink = props => {
  const { name: ignoredName, params: ignoredParams, to: ignoredTo, ...rest } = props;
  const { name, to } = useSellLink();
  return <NamedLink {...rest} name={name} to={to} />;
};

export default SellLink;
