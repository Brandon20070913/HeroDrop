import React, { useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { ensureCurrentUser } from '../../util/data';
import { showCreateListingLinkForUser, showPaymentDetailsForUser } from '../../util/userHelpers';
import { useMounted } from '../../util/capeswapSafety';
import { useFamilyMode, withoutFamilyHidden } from '../../util/capeswapFamilyMode';
import { wishlistOf } from '../../util/capeswapWishlist';
import { followingOfUser, useFollowsOn } from '../../util/capeswapFollows';
import {
  alertsCore,
  alertsOfUser,
  pauseAlert,
  removeAlert,
  searchOfAlert,
  useAlertsOn,
} from '../../util/capeswapAlerts';

import { fetchCurrentUser } from '../../ducks/user.duck';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';

import { H3, LayoutSideNavigation, ListingCard, NamedLink, Page, UserNav } from '../../components';
import { PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './CapeSwapAlertsPage.module.css';

// The same hints the browse page gives the browser for picking a photo size
const CARD_RENDER_SIZES = ['(max-width: 437px) 100vw', '(max-width: 767px) 50vw', '250px'].join(
  ', '
);

const NO_IDS = [];

const isSold = listing => listing?.currentStock?.attributes?.quantity === 0;

/**
 * What a find was found for, in words: the alert's or the wish's name, or "You hearted this".
 */
const sourceOf = (match, alerts, wishes) => {
  if (match.k.startsWith('a:')) {
    const alert = alerts.saved.find(a => alertsCore.sourceKeyOf.alert(a.id) === match.k);
    return alert?.label ? { id: 'HeroDrop.alerts.page.for.alert', label: alert.label } : null;
  }
  if (match.k.startsWith('w:')) {
    const wish = wishes.find(w => alertsCore.sourceKeyOf.wish(w.id) === match.k);
    return wish ? { id: 'HeroDrop.alerts.page.for.wish', label: wish.title } : null;
  }
  // Follow a seller (FOLLOW_SELLERS): a new listing from a seller the member follows. The
  // seller is not named here: the card under it shows the seller, like every card.
  if (alertsCore.followedSellerOf(match.k)) {
    return { id: 'HeroDrop.alerts.page.for.follow', label: '' };
  }
  return { id: 'HeroDrop.alerts.page.for.heart', label: '' };
};

/**
 * One saved alert: its name, what kind it is, and its two buttons.
 */
const AlertRow = ({ alert, busy, onPause, onDelete }) => {
  const intl = useIntl();
  const label = alert.label || intl.formatMessage({ id: 'HeroDrop.alerts.label.fallback' });
  const isSearch = alert.kind === alertsCore.KIND_SEARCH;
  return (
    <li className={css.alert}>
      <div className={css.alertText}>
        <p className={css.alertLabel}>{label}</p>
        <p className={css.alertKind}>
          <FormattedMessage
            id={isSearch ? 'HeroDrop.alerts.page.kindSearch' : 'HeroDrop.alerts.page.kindItem'}
          />
          {alert.paused ? (
            <span className={css.paused}>
              <FormattedMessage id="HeroDrop.alerts.page.paused" />
            </span>
          ) : null}
        </p>
        {isSearch ? (
          <NamedLink
            name="SearchPage"
            to={{ search: `?${searchOfAlert(alert)}` }}
            className={css.alertLink}
          >
            <FormattedMessage id="HeroDrop.alerts.page.seeResults" />
          </NamedLink>
        ) : null}
      </div>
      <div className={css.alertActions}>
        <PillButton
          variant="secondary"
          disabled={busy}
          onClick={() => onPause(alert)}
          aria-label={intl.formatMessage(
            {
              id: alert.paused
                ? 'HeroDrop.alerts.page.resumeLabel'
                : 'HeroDrop.alerts.page.pauseLabel',
            },
            { label }
          )}
        >
          <FormattedMessage
            id={alert.paused ? 'HeroDrop.alerts.page.resume' : 'HeroDrop.alerts.page.pause'}
          />
        </PillButton>
        <PillButton
          variant="quiet"
          disabled={busy}
          onClick={() => onDelete(alert)}
          aria-label={intl.formatMessage({ id: 'HeroDrop.alerts.page.deleteLabel' }, { label })}
        >
          <FormattedMessage id="HeroDrop.alerts.page.delete" />
        </PillButton>
      </div>
    </li>
  );
};

/**
 * CapeSwap alerts (Build 7, switch ALERTS): Account settings > Alerts (/account/alerts).
 *
 * The member's saved alerts (pause, turn back on, delete) and what was found for them, their
 * hearts and their wishes, newest first, as normal listing cards. Everything is read from the
 * member's own account; changes go through this site's server.
 *
 * "Not found" while alerts are off. What depends on who is signed in is drawn after the page
 * has loaded in the browser, because the server draws pages signed out.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router (server-side "not found")
 * @returns {JSX.Element}
 */
const CapeSwapAlertsPage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const on = useAlertsOn();
  const mounted = useMounted();
  const familyMode = useFamilyMode();
  const currentUser = useSelector(state => state.user.currentUser);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const pageState = useSelector(state => state.CapeSwapAlertsPage) || {};
  const listingIds = pageState.listingIds || NO_IDS;
  // The listings with their seller, photo and stock put back together. Done only when the
  // loaded data changes, not on every redraw.
  const entities = useSelector(state => state.marketplaceData.entities);
  const loaded = useMemo(() => getListingsById({ marketplaceData: { entities } }, listingIds), [
    entities,
    listingIds,
  ]);
  const [busyId, setBusyId] = useState(null);
  const [failed, setFailed] = useState(false);

  const user = ensureCurrentUser(mounted ? currentUser : null);
  const alerts = useMemo(() => alertsOfUser(user), [user]);
  const wishes = useMemo(() => wishlistOf(user), [user]);
  // Follow a seller: a find from a followed seller shows only while FOLLOW_SELLERS is on and
  // the member still follows that seller (and has no block with them)
  const followsOn = useFollowsOn();
  const following = useMemo(() => (followsOn ? followingOfUser(user) : []), [followsOn, user]);

  if (!on) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  // One card for each listing, with the newest reason it was found
  const listings = withoutFamilyHidden(loaded, familyMode);
  const finds = [...alerts.matches]
    .reverse()
    .filter(match => {
      const sellerId = alertsCore.followedSellerOf(match.k);
      return !sellerId || following.includes(sellerId);
    })
    .filter((match, i, all) => all.findIndex(other => other.l === match.l) === i)
    .map(match => ({
      match,
      listing: listings.find(l => l.id.uuid === match.l),
      source: sourceOf(match, alerts, wishes),
    }))
    .filter(find => !!find.listing);

  const change = (alert, call) => {
    setBusyId(alert.id);
    setFailed(false);
    call().then(answer => {
      setFailed(!answer?.ok);
      // The account as the server saved it
      Promise.resolve(dispatch(fetchCurrentUser({ enforce: true })))
        .catch(() => null)
        .then(() => setBusyId(null));
    });
  };
  const onPause = alert => change(alert, () => pauseAlert(alert.id, !alert.paused));
  const onDelete = alert => change(alert, () => removeAlert(alert.id));

  const title = intl.formatMessage({ id: 'HeroDrop.alerts.page.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);
  const { showPayoutDetails, showPaymentMethods } = showPaymentDetailsForUser(config, currentUser);
  const ready = !!user.id;
  const findsReady = ready && pageState.queried && !pageState.queryInProgress;

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled}>
      <LayoutSideNavigation
        topbar={
          <>
            <TopbarContainer
              desktopClassName={css.desktopTopbar}
              mobileClassName={css.mobileTopbar}
            />
            <UserNav
              currentPage="CapeSwapAlertsPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        sideNav={null}
        useAccountSettingsNav
        accountSettingsNavProps={{
          currentPage: 'CapeSwapAlertsPage',
          showPaymentMethods,
          showPayoutDetails,
        }}
        footer={<FooterContainer />}
        intl={intl}
      >
        <div className={css.content}>
          <H3 as="h1">{title}</H3>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.alerts.page.intro" />
          </p>

          <section className={css.section} aria-labelledby="capeswapAlertsSaved">
            <div className={css.sectionHead}>
              <h2 id="capeswapAlertsSaved" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.alerts.page.savedTitle" />
              </h2>
              {ready ? (
                <p className={css.count}>
                  <FormattedMessage
                    id="HeroDrop.alerts.page.savedCount"
                    values={{ count: alerts.saved.length, max: alertsCore.maxAlerts() }}
                  />
                </p>
              ) : null}
            </div>
            {!ready ? (
              <p className={css.empty}>
                <FormattedMessage id="HeroDrop.alerts.page.loading" />
              </p>
            ) : null}
            {ready && alerts.saved.length === 0 ? (
              <p className={css.empty}>
                <FormattedMessage id="HeroDrop.alerts.page.savedEmpty" />
              </p>
            ) : null}
            {alerts.saved.length > 0 ? (
              <ul className={css.alerts}>
                {alerts.saved.map(alert => (
                  <AlertRow
                    key={alert.id}
                    alert={alert}
                    busy={busyId === alert.id}
                    onPause={onPause}
                    onDelete={onDelete}
                  />
                ))}
              </ul>
            ) : null}
            <p className={css.error} role="alert">
              {failed ? <FormattedMessage id="HeroDrop.alerts.page.error" /> : null}
            </p>
          </section>

          <section className={css.section} aria-labelledby="capeswapAlertsFound">
            <div className={css.sectionHead}>
              <h2 id="capeswapAlertsFound" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.alerts.page.foundTitle" />
              </h2>
            </div>
            {pageState.queryError ? (
              <p className={css.error} role="alert">
                <FormattedMessage id="HeroDrop.alerts.page.foundLoadError" />
              </p>
            ) : null}
            {!findsReady && !pageState.queryError && finds.length === 0 ? (
              <p className={css.empty}>
                <FormattedMessage id="HeroDrop.alerts.page.loading" />
              </p>
            ) : null}
            {findsReady && finds.length === 0 ? (
              <p className={css.empty}>
                <FormattedMessage id="HeroDrop.alerts.page.foundEmpty" />
              </p>
            ) : null}
            {finds.length > 0 ? (
              <ul className={css.cards}>
                {finds.map(({ match, listing, source }) => (
                  <li key={listing.id.uuid} className={css.cardItem}>
                    <p className={css.why}>
                      <span className={css.reason}>
                        <FormattedMessage id={`HeroDrop.alerts.page.reason.${match.r}`} />
                      </span>
                      {source ? (
                        <span className={css.source}>
                          <FormattedMessage id={source.id} values={{ label: source.label }} />
                        </span>
                      ) : null}
                    </p>
                    <ListingCard
                      className={css.card}
                      listing={listing}
                      renderSizes={CARD_RENDER_SIZES}
                      isSold={isSold(listing)}
                      // A find stays on this list wherever it ships
                      keepWhenNotShipped
                    />
                  </li>
                ))}
              </ul>
            ) : null}
          </section>

          <section className={css.section} aria-labelledby="capeswapAlertsEmail">
            <div className={css.sectionHead}>
              <h2 id="capeswapAlertsEmail" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.alerts.page.emailTitle" />
              </h2>
            </div>
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.alerts.page.emailText" />
            </p>
            <NamedLink name="CapeSwapEmailSettingsPage" className={css.alertLink}>
              <FormattedMessage id="HeroDrop.alerts.page.emailLink" />
            </NamedLink>
          </section>
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

export default CapeSwapAlertsPage;
