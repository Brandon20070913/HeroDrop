import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { ensureCurrentUser } from '../../util/data';
import { types as sdkTypes } from '../../util/sdkLoader';
import { showCreateListingLinkForUser, showPaymentDetailsForUser } from '../../util/userHelpers';
import { formatSellerName } from '../../util/heroDropListing';
import { useMounted } from '../../util/capeswapSafety';
import { useBuying } from '../../util/capeswapBuying';
import {
  followProblemOf,
  followSeller,
  followingOfUser,
  followsCore,
  unfollowSeller,
  useFollowsOn,
} from '../../util/capeswapFollows';
import configCapeSwapBuying from '../../config/configCapeSwapBuying';

import { fetchCurrentUser } from '../../ducks/user.duck';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getMarketplaceEntities } from '../../ducks/marketplaceData.duck';

import { Avatar, H3, LayoutSideNavigation, NamedLink, Page, UserNav } from '../../components';
import { LinkButton, PillButton } from '../../components/CapeSwapOneTap/CapeSwapOneTap';
import { FollowerCount } from '../../components/CapeSwapFollow/FollowButton';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import { SELLER_FAILED, SELLER_GONE, SELLER_OK, loadFollowedSellers } from './followedSellers';
import css from './CapeSwapFollowingPage.module.css';

const { UUID } = sdkTypes;
const NO_IDS = [];

/**
 * One seller the member follows: their picture and name (a link to their page) and "Unfollow".
 * A seller whose account is gone has no page: the row says so and offers "Remove".
 */
const SellerRow = ({ id, seller, status, busy, onUnfollow }) => {
  const intl = useIntl();
  if (!status) {
    // Their profile is still being read: a gray row holds the place
    return (
      <li className={css.row} aria-hidden="true" data-testid="following-row-loading">
        <span className={css.skeletonAvatar} />
        <span className={css.skeletonLine} />
      </li>
    );
  }
  const isOk = status === SELLER_OK && !!seller?.id;
  const name = isOk ? formatSellerName(seller.attributes?.profile?.displayName) : '';
  const shownName =
    name ||
    intl.formatMessage({
      id:
        status === SELLER_FAILED
          ? 'HeroDrop.follow.page.rowFailed'
          : 'HeroDrop.follow.page.rowGone',
    });
  return (
    <li className={css.row} data-testid="following-row">
      {isOk ? (
        <Avatar className={css.avatar} user={seller} renderSizes="48px" disableProfileLink />
      ) : (
        <span className={css.noAvatar} aria-hidden="true" />
      )}
      <div className={css.rowText}>
        {isOk && name ? (
          <NamedLink className={css.name} name="ProfilePage" params={{ id }} translate="no">
            {name}
          </NamedLink>
        ) : (
          <p className={css.nameGone}>{shownName}</p>
        )}
        {isOk ? (
          <NamedLink className={css.shopLink} name="ProfilePage" params={{ id }}>
            <FormattedMessage id="HeroDrop.follow.page.viewShop" />
          </NamedLink>
        ) : null}
      </div>
      <PillButton
        className={css.unfollow}
        variant="secondary"
        disabled={busy}
        onClick={() => onUnfollow(id, isOk ? name : '')}
        aria-label={intl.formatMessage(
          {
            id:
              status === SELLER_GONE
                ? 'HeroDrop.follow.page.removeLabel'
                : 'HeroDrop.follow.page.unfollowLabel',
          },
          { name: shownName }
        )}
      >
        <FormattedMessage
          id={
            status === SELLER_GONE ? 'HeroDrop.follow.page.remove' : 'HeroDrop.follow.page.unfollow'
          }
        />
      </PillButton>
    </li>
  );
};

/**
 * CapeSwap Follow a seller (switch FOLLOW_SELLERS): Account settings > Following
 * (/account/following).
 *
 * The sellers the member follows, the newest first, each with "Unfollow" (and "Follow again"
 * right after, in case it was a slip). Above the list, the member's own follower count: a
 * number only, for their eyes only. Nobody ever sees who follows whom.
 *
 * "Not found" while the switch is off. What depends on who is signed in is drawn after the
 * page has loaded in the browser, because the server draws pages signed out.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router (server-side "not found")
 * @returns {JSX.Element}
 */
const CapeSwapFollowingPage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const dispatch = useDispatch();
  const on = useFollowsOn();
  const alertsOn = useBuying('alerts');
  const mounted = useMounted();
  const currentUser = useSelector(state => state.user.currentUser);
  const hasListings = useSelector(state => state.user.currentUserHasListings === true);
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const pageSize = configCapeSwapBuying.follows?.pageSize || 12;
  const [shownCount, setShownCount] = useState(pageSize);
  // { [seller id]: 'ok' | 'gone' | 'failed' }; a seller without an entry is still being read
  const [statuses, setStatuses] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [problem, setProblem] = useState(null);
  // The seller the member just unfollowed, for "Follow again"
  const [undo, setUndo] = useState(null);
  // Sellers unfollowed on this page. They stay off the list even when reading the account
  // again fails (it can fail without saying so, and the server did save the unfollow).
  const [unfollowed, setUnfollowed] = useState(NO_IDS);
  const noticeRef = useRef(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const user = ensureCurrentUser(mounted ? currentUser : null);
  const ready = on && !!user.id;
  // The newest follow first
  const following = useMemo(
    () =>
      ready ? [...followingOfUser(user)].reverse().filter(id => !unfollowed.includes(id)) : NO_IDS,
    [ready, user, unfollowed]
  );
  const shownIds = useMemo(() => following.slice(0, shownCount), [following, shownCount]);
  const shownKey = shownIds.join(',');

  const refs = useMemo(() => shownIds.map(id => ({ id: new UUID(id), type: 'user' })), [shownKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const entities = useSelector(state => state.marketplaceData.entities);
  const sellers = useMemo(() => getMarketplaceEntities({ marketplaceData: { entities } }, refs), [
    entities,
    refs,
  ]);

  const load = ids => {
    if (ids.length === 0) {
      return;
    }
    dispatch(loadFollowedSellers(ids, config)).then(found => {
      if (alive.current) {
        setStatuses(known => ({ ...known, ...found }));
      }
    });
  };

  // Read the profiles of the sellers on the page that were not read yet
  useEffect(() => {
    if (ready) {
      load(shownIds.filter(id => !statuses[id]));
    }
  }, [ready, shownKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!on) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const failedIds = shownIds.filter(id => statuses[id] === SELLER_FAILED);
  const retry = () => {
    setStatuses(known =>
      Object.keys(known).reduce(
        (kept, id) => (failedIds.includes(id) ? kept : { ...kept, [id]: known[id] }),
        {}
      )
    );
    load(failedIds);
  };

  const refresh = () =>
    Promise.resolve(dispatch(fetchCurrentUser({ enforce: true }))).catch(() => null);

  const onUnfollow = (id, name) => {
    setBusyId(id);
    setProblem(null);
    unfollowSeller(id).then(answer => {
      if (!alive.current) {
        return;
      }
      if (!answer?.ok) {
        setProblem(followProblemOf(answer));
        setBusyId(null);
        return;
      }
      setUnfollowed(ids => [...ids, id]);
      refresh().then(() => {
        if (alive.current) {
          setBusyId(null);
          setUndo({ id, name });
          // The row is gone: the keyboard goes to the line that says so
          window.requestAnimationFrame(() => noticeRef.current?.focus());
        }
      });
    });
  };

  const onFollowAgain = () => {
    if (!undo) {
      return;
    }
    const { id } = undo;
    setBusyId(id);
    setProblem(null);
    followSeller(id).then(answer => {
      if (!alive.current) {
        return;
      }
      if (!answer?.ok) {
        setProblem(followProblemOf(answer));
        setBusyId(null);
        return;
      }
      setUnfollowed(ids => ids.filter(other => other !== id));
      refresh().then(() => {
        if (alive.current) {
          setBusyId(null);
          setUndo(null);
        }
      });
    });
  };

  const title = intl.formatMessage({ id: 'HeroDrop.follow.page.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);
  const { showPayoutDetails, showPaymentMethods } = showPaymentDetailsForUser(config, currentUser);
  const more = following.length - shownIds.length;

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
              currentPage="CapeSwapFollowingPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        sideNav={null}
        useAccountSettingsNav
        accountSettingsNavProps={{
          currentPage: 'CapeSwapFollowingPage',
          showPaymentMethods,
          showPayoutDetails,
        }}
        footer={<FooterContainer />}
        intl={intl}
      >
        <div className={css.content}>
          <H3 as="h1">{title}</H3>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.follow.page.intro" />
          </p>

          <section className={css.section} aria-labelledby="capeswapFollowingList">
            <div className={css.sectionHead}>
              <h2 id="capeswapFollowingList" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.follow.page.listTitle" />
              </h2>
              {ready ? (
                <p className={css.count}>
                  <FormattedMessage
                    id="HeroDrop.follow.page.listCount"
                    values={{ count: following.length, max: followsCore.maxFollowing() }}
                  />
                </p>
              ) : null}
            </div>

            <div
              ref={noticeRef}
              tabIndex={-1}
              className={css.notice}
              role="status"
              data-testid="following-notice"
            >
              {undo ? (
                <>
                  <span>
                    <FormattedMessage
                      id={
                        undo.name
                          ? 'HeroDrop.follow.page.unfollowed'
                          : 'HeroDrop.follow.page.unfollowedNoName'
                      }
                      values={{ name: undo.name }}
                    />
                  </span>{' '}
                  <LinkButton onClick={onFollowAgain} disabled={busyId === undo.id}>
                    <FormattedMessage id="HeroDrop.follow.page.followAgain" />
                  </LinkButton>
                </>
              ) : null}
            </div>

            {!ready ? (
              <p className={css.empty}>
                <FormattedMessage id="HeroDrop.follow.page.loading" />
              </p>
            ) : null}
            {ready && following.length === 0 ? (
              <div className={css.empty} data-testid="following-empty">
                <p className={css.emptyTitle}>
                  <FormattedMessage id="HeroDrop.follow.page.emptyTitle" />
                </p>
                <p className={css.emptyText}>
                  <FormattedMessage id="HeroDrop.follow.page.emptyText" />
                </p>
                <NamedLink name="SearchPage" className={css.emptyLink}>
                  <FormattedMessage id="HeroDrop.follow.page.emptyLink" />
                </NamedLink>
              </div>
            ) : null}
            {shownIds.length > 0 ? (
              <ul className={css.rows}>
                {shownIds.map(id => (
                  <SellerRow
                    key={id}
                    id={id}
                    seller={sellers.find(s => s?.id?.uuid === id)}
                    status={statuses[id]}
                    busy={busyId === id}
                    onUnfollow={onUnfollow}
                  />
                ))}
              </ul>
            ) : null}
            {shownIds.some(id => !statuses[id]) ? (
              <p className={css.visuallyHidden} role="status">
                <FormattedMessage id="HeroDrop.follow.page.loading" />
              </p>
            ) : null}
            {failedIds.length > 0 ? (
              <p className={css.retry}>
                <FormattedMessage id="HeroDrop.follow.page.loadError" />{' '}
                <LinkButton onClick={retry}>
                  <FormattedMessage id="HeroDrop.follow.page.tryAgain" />
                </LinkButton>
              </p>
            ) : null}
            {more > 0 ? (
              <PillButton
                className={css.more}
                variant="secondary"
                onClick={() => setShownCount(count => count + pageSize)}
              >
                <FormattedMessage id="HeroDrop.follow.page.showMore" values={{ count: more }} />
              </PillButton>
            ) : null}
            <p className={css.error} role="alert">
              {problem ? (
                <FormattedMessage
                  id={`HeroDrop.follow.problem.${problem}`}
                  values={{ max: followsCore.maxFollowing() }}
                />
              ) : null}
            </p>
          </section>

          <section className={css.section} aria-labelledby="capeswapFollowingPrivate">
            <div className={css.sectionHead}>
              <h2 id="capeswapFollowingPrivate" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.follow.page.privateTitle" />
              </h2>
            </div>
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.follow.page.privateText" />
            </p>
            {/* The member's own follower count. A buyer who has never listed anything and
                has no followers is not told "No followers yet". */}
            <FollowerCount
              userId={user.id?.uuid}
              className={css.followers}
              hideZero={!hasListings}
            />
          </section>

          {alertsOn ? (
            <section className={css.section} aria-labelledby="capeswapFollowingEmail">
              <div className={css.sectionHead}>
                <h2 id="capeswapFollowingEmail" className={css.sectionTitle}>
                  <FormattedMessage id="HeroDrop.follow.page.emailTitle" />
                </h2>
              </div>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.follow.page.emailText" />
              </p>
              <NamedLink name="CapeSwapEmailSettingsPage" className={css.link}>
                <FormattedMessage id="HeroDrop.follow.page.emailLink" />
              </NamedLink>
            </section>
          ) : null}
        </div>
      </LayoutSideNavigation>
    </Page>
  );
};

export default CapeSwapFollowingPage;
