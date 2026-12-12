import { useLocation } from 'react-router-dom';

import { useRouteConfiguration } from '../../../context/routeConfigurationContext';
import { PROFILE_PAGE_PENDING_APPROVAL_VARIANT } from '../../../util/urlHelpers';
import { pathByRouteName } from '../../../util/routes';

/**
 * CapeSwap: the signed-in member's own public profile page, for the top bar's avatar and the
 * "View profile" links. The rule is the Avatar's: a member whose account is not active yet
 * (waiting for approval, for example) sees their profile at its own address.
 *
 * @param {Object?} currentUser API entity
 * @returns {Object|null} NamedLink props ({ name, params }), or null while the member's data
 *   is still loading
 */
export const ownProfileLinkProps = currentUser => {
  const uuid = currentUser?.id?.uuid;
  if (!uuid) {
    return null;
  }
  const state = currentUser?.attributes?.state;
  if (state && state !== 'active') {
    const variant = state === 'pendingApproval' ? PROFILE_PAGE_PENDING_APPROVAL_VARIANT : state;
    return { name: 'ProfilePageVariant', params: { id: uuid, variant } };
  }
  return { name: 'ProfilePage', params: { id: uuid } };
};

/**
 * The same, with the page's address and whether the member is on that page right now.
 *
 * @param {Object?} currentUser API entity
 * @returns {{ linkProps: Object|null, pathname: string|null, isCurrent: boolean }}
 */
export const useOwnProfileLink = currentUser => {
  const routeConfiguration = useRouteConfiguration();
  const location = useLocation();
  const linkProps = ownProfileLinkProps(currentUser);
  const pathname = linkProps
    ? pathByRouteName(linkProps.name, routeConfiguration, linkProps.params)
    : null;
  const isCurrent = !!pathname && location?.pathname === pathname;
  return { linkProps, pathname, isCurrent };
};
