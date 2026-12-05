import React from 'react';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { pathByRouteName } from '../../util/routes';
import { getPolicyLinkProps } from '../../util/heroDropPolicy';

import NamedLink from '../NamedLink/NamedLink';

/**
 * HeroDrop: a link to one of the policy pages (Fees, Shipping rules, Returns and refunds).
 *
 * It draws nothing while the policy links are switched off in config/configHeroDropPolicy.js,
 * or when the site has no such page, so it never points at nothing.
 *
 * With "newTab" the page opens in a new browser tab. That is for links inside a form (the
 * sell form, the checkout), where leaving the page would lose what the visitor typed.
 *
 * @component
 * @param {Object} props
 * @param {'fees'|'shipping'|'returns'} props.page which policy page to open
 * @param {string?} props.className the link's style
 * @param {boolean?} props.newTab open the page in a new tab
 * @param {string?} props.ariaLabel what a screen reader says, when the visible words are not enough
 * @param {ReactNode} props.children the link's words
 * @returns {JSX.Element|null} the link, or nothing
 */
const PolicyPageLink = props => {
  const { page, className, newTab = false, ariaLabel, children } = props;
  const routeConfiguration = useRouteConfiguration();
  const linkProps = getPolicyLinkProps(page);

  if (!linkProps || !Array.isArray(routeConfiguration)) {
    return null;
  }
  if (!routeConfiguration.some(route => route.name === linkProps.name)) {
    return null;
  }

  if (!newTab) {
    return (
      <NamedLink {...linkProps} className={className} ariaLabel={ariaLabel}>
        {children}
      </NamedLink>
    );
  }

  const ariaLabelMaybe = ariaLabel ? { 'aria-label': ariaLabel } : {};
  return (
    <a
      className={className}
      href={pathByRouteName(linkProps.name, routeConfiguration, linkProps.params)}
      target="_blank"
      rel="noopener noreferrer"
      {...ariaLabelMaybe}
    >
      {children}
    </a>
  );
};

export default PolicyPageLink;
