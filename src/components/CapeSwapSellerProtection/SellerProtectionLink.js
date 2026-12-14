import React from 'react';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { pathByRouteName } from '../../util/routes';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';

import NamedLink from '../NamedLink/NamedLink';

const PAGE = 'SellerProtectionPage';

/**
 * CapeSwap launch basics, Build 4: a link to the Seller Protection page. It draws nothing while
 * Build 4 is off, so nothing links to the page until then.
 *
 * With "newTab" the page opens in a new browser tab, for links inside a form (the sell form),
 * where leaving the page would lose what the seller typed.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className the link's style
 * @param {boolean?} props.newTab open the page in a new tab
 * @param {string?} props.ariaLabel what a screen reader says, when the visible words are not enough
 * @param {ReactNode} props.children the link's words
 * @returns {JSX.Element|null}
 */
const SellerProtectionLink = props => {
  const { className, newTab = false, ariaLabel, children } = props;
  const isOn = useLaunchBasic('sellerProtection');
  const routeConfiguration = useRouteConfiguration();
  const hasPage =
    Array.isArray(routeConfiguration) && routeConfiguration.some(route => route.name === PAGE);
  if (!isOn || !hasPage) {
    return null;
  }
  if (!newTab) {
    return (
      <NamedLink name={PAGE} className={className} ariaLabel={ariaLabel}>
        {children}
      </NamedLink>
    );
  }
  const ariaLabelMaybe = ariaLabel ? { 'aria-label': ariaLabel } : {};
  return (
    <a
      className={className}
      href={pathByRouteName(PAGE, routeConfiguration, {})}
      target="_blank"
      rel="noopener noreferrer"
      {...ariaLabelMaybe}
    >
      {children}
    </a>
  );
};

export default SellerProtectionLink;
