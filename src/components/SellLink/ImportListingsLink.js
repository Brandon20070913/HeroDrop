import React from 'react';

import { useImportListingsLink } from '../../util/capeswapSellLink';
import NamedLink from '../NamedLink/NamedLink';

/**
 * CapeSwap: a link to the eBay import tool. The tool needs an account, so a member goes straight
 * to it and a visitor goes to sign up (or log in) first, and from there on to the tool
 * (util/capeswapSellLink.js).
 *
 * @component
 * @param {Object} props the same as NamedLink's, without the page: this component picks it
 * @returns {JSX.Element}
 */
const ImportListingsLink = props => {
  const { name: ignoredName, params: ignoredParams, to: ignoredTo, ...rest } = props;
  const { name, to } = useImportListingsLink();
  return <NamedLink {...rest} name={name} to={to} />;
};

export default ImportListingsLink;
