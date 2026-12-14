import React, { useCallback, useEffect, useState } from 'react';
import classNames from 'classnames';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { isRanksOn, LEGEND } from '../../util/capeswapRanks';
import { isBadgeGuideOn } from '../../util/capeswapSellerTrust';
import { formatSellerName } from '../../util/heroDropListing';

import { Avatar, LayoutSingleColumn, NamedLink, Page } from '../../components';
import RankFrame from '../../components/CapeSwapRank/RankFrame';
import MonthlyLeaderboards from './MonthlyLeaderboards';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './HallOfFamePage.module.css';

const HALL_OF_FAME_URL = '/api/capeswap/hall-of-fame';

/**
 * A member from the list, shaped like a Sharetribe user so the avatar and the rank frame draw
 * it the same way as everywhere else. The server listed only Legends.
 */
export const userFromMember = member => ({
  id: { uuid: member.id },
  type: 'user',
  attributes: {
    banned: false,
    deleted: false,
    profile: {
      displayName: member.name,
      abbreviatedName: member.initials,
      metadata: { rank: { level: LEGEND } },
    },
  },
  profileImage: member.image
    ? {
        id: { uuid: `${member.id}-image` },
        type: 'image',
        attributes: { variants: member.image },
      }
    : null,
});

const MemberList = ({ members, emptyId, labelId }) => {
  const intl = useIntl();
  if (members.length === 0) {
    return (
      <p className={css.empty}>
        <FormattedMessage id={emptyId} />
      </p>
    );
  }
  return (
    <ul className={css.members} aria-label={intl.formatMessage({ id: labelId })}>
      {members.map(member => {
        const user = userFromMember(member);
        return (
          <li key={member.id} className={css.member}>
            <NamedLink className={css.memberLink} name="ProfilePage" params={{ id: member.id }}>
              <RankFrame user={user} size="medium">
                <Avatar className={css.avatar} user={user} renderSizes="72px" disableProfileLink />
              </RankFrame>
              <span className={css.memberName}>{formatSellerName(member.name)}</span>
            </NamedLink>
          </li>
        );
      })}
    </ul>
  );
};

/**
 * CapeSwap trust rebuild (6-3): the Hall of Fame, the Legend perk. Legend sellers, and Legend
 * buyers who chose to show their name. The list comes from the server (Legends' public names
 * and photos only); it is read after the page opens, so the page the server draws is the same
 * for everyone.
 */
const HallOfFamePage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [state, setState] = useState({ status: 'loading', sellers: [], buyers: [] });
  // User friction #10: the monthly boards come a moment later than the Legends
  const [boardsSettled, setBoardsSettled] = useState(false);
  const onBoardsSettled = useCallback(() => setBoardsSettled(true), []);

  useEffect(() => {
    if (!isRanksOn()) {
      return undefined;
    }
    let active = true;
    fetch(HALL_OF_FAME_URL, { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : Promise.reject(new Error(res.status))))
      .then(body => {
        if (active) {
          setState({
            status: body.available ? 'ready' : 'unavailable',
            sellers: Array.isArray(body.sellers) ? body.sellers : [],
            buyers: Array.isArray(body.buyers) ? body.buyers : [],
          });
        }
      })
      .catch(() => {
        if (active) {
          setState({ status: 'failed', sellers: [], buyers: [] });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isRanksOn()) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage({ id: 'HeroDrop.hallOfFame.pageTitle' }, { marketplaceName });
  const description = intl.formatMessage({ id: 'HeroDrop.hallOfFame.pageDescription' });

  const body =
    state.status === 'loading' ? (
      <p className={css.status} role="status">
        <FormattedMessage id="HeroDrop.hallOfFame.loading" />
      </p>
    ) : state.status === 'unavailable' || state.status === 'failed' ? (
      <p className={css.status} role="status">
        <FormattedMessage id={`HeroDrop.hallOfFame.${state.status}`} />
      </p>
    ) : (
      <>
        <section className={css.section} aria-labelledby="hall-sellers-title">
          <h2 id="hall-sellers-title" className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.hallOfFame.sellersTitle" />
          </h2>
          <MemberList
            members={state.sellers}
            emptyId="HeroDrop.hallOfFame.sellersEmpty"
            labelId="HeroDrop.hallOfFame.sellersTitle"
          />
        </section>
        <section className={css.section} aria-labelledby="hall-buyers-title">
          <h2 id="hall-buyers-title" className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.hallOfFame.buyersTitle" />
          </h2>
          <p className={css.sectionNote}>
            <FormattedMessage id="HeroDrop.hallOfFame.buyersNote" />
          </p>
          <MemberList
            members={state.buyers}
            emptyId="HeroDrop.hallOfFame.buyersEmpty"
            labelId="HeroDrop.hallOfFame.buyersTitle"
          />
        </section>
      </>
    );

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        {/* User friction #10: while the lists are on their way, the page is at least one screen
            tall, so the footer is out of sight and nothing on the screen moves when they come */}
        <div
          className={classNames(css.root, {
            [css.waiting]: state.status === 'loading' || !boardsSettled,
          })}
        >
          <header className={css.header}>
            <span className={css.eyebrow}>
              <FormattedMessage id="HeroDrop.hallOfFame.eyebrow" />
            </span>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.hallOfFame.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.hallOfFame.lead" />
            </p>
            {/* 6-1 The badge guide explains the ranks */}
            {isBadgeGuideOn() ? (
              <NamedLink name="BadgeGuidePage" className={css.guideLink}>
                <FormattedMessage id="HeroDrop.hallOfFame.guideLink" />
              </NamedLink>
            ) : null}
          </header>
          {body}
          {/* 6-4 This month's leaderboards, under the Legends. Hidden while nobody is on them. */}
          <MonthlyLeaderboards
            onSettled={onBoardsSettled}
            isHeldBack={state.status === 'loading'}
          />
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default HallOfFamePage;
