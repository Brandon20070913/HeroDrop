import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isLeaderboardsOn } from '../../util/capeswapRanks';
import { formatSellerName } from '../../util/heroDropListing';

import { Avatar, NamedLink } from '../../components';
import RankFrame from '../../components/CapeSwapRank/RankFrame';

import css from './MonthlyLeaderboards.module.css';

const LEADERBOARDS_URL = '/api/capeswap/leaderboards';

/**
 * A member on a board, shaped like a Sharetribe user so the avatar and the rank frame draw it
 * the same way as everywhere else.
 */
const userFromEntry = entry => ({
  id: { uuid: entry.id },
  type: 'user',
  attributes: {
    banned: false,
    deleted: false,
    profile: {
      displayName: entry.name,
      abbreviatedName: entry.initials,
      metadata: entry.rank ? { rank: { level: entry.rank } } : {},
    },
  },
  profileImage: entry.image
    ? { id: { uuid: `${entry.id}-image` }, type: 'image', attributes: { variants: entry.image } }
    : null,
});

const Member = ({ entry }) => {
  const user = userFromEntry(entry);
  return (
    <NamedLink className={css.member} name="ProfilePage" params={{ id: entry.id }}>
      <RankFrame user={user} size="small">
        <Avatar className={css.avatar} user={user} renderSizes="48px" disableProfileLink />
      </RankFrame>
      <span className={css.name}>{formatSellerName(entry.name)}</span>
    </NamedLink>
  );
};

const HiddenCollector = () => (
  <span className={css.member}>
    <span className={css.hiddenAvatar} aria-hidden="true">
      ?
    </span>
    <span className={css.name}>
      <FormattedMessage id="HeroDrop.leaderboards.hiddenCollector" />
    </span>
  </span>
);

const Board = ({ id, titleId, children }) => (
  <section className={css.board} aria-labelledby={id}>
    <h3 id={id} className={css.boardTitle}>
      <FormattedMessage id={titleId} />
    </h3>
    <ol className={css.list}>{children}</ol>
  </section>
);

/**
 * CapeSwap trust rebuild (6-4): "This month's leaderboards" on the Hall of Fame page. Top
 * sellers (sales this month and "Matched the listing" %) and top collectors (orders this month).
 * No amounts. A collector who didn't turn on "Show my name" is "Collector (hidden)", and the
 * server never sends who they are. A board with nobody on it is hidden; with both empty, the
 * whole section is. Asked after the page opens, so the page the server draws is the same for
 * everyone.
 *
 * @component
 * @param {Object} props
 * @param {Function?} props.onSettled user friction #10: called once the boards have come (or
 *   won't come), so the page can stop keeping room for them
 * @param {boolean?} props.isHeldBack user friction #10: true while the Legends above are still
 *   on their way, so the boards don't show first and then get pushed down
 * @returns {JSX.Element|null}
 */
const MonthlyLeaderboards = props => {
  const { onSettled, isHeldBack = false } = props;
  const intl = useIntl();
  const [boards, setBoards] = useState(null);

  useEffect(() => {
    if (!isLeaderboardsOn() || typeof fetch !== 'function') {
      onSettled?.();
      return undefined;
    }
    let active = true;
    fetch(LEADERBOARDS_URL, { credentials: 'same-origin' })
      .then(res => (res.ok ? res.json() : null))
      .catch(() => null)
      .then(body => {
        if (active) {
          setBoards(body?.ok && body.available ? body : null);
          onSettled?.();
        }
      });
    // Asked once, when the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => {
      active = false;
    };
  }, []);

  const sellers = Array.isArray(boards?.sellers) ? boards.sellers : [];
  const collectors = Array.isArray(boards?.collectors) ? boards.collectors : [];
  if (isHeldBack || !isLeaderboardsOn() || (sellers.length === 0 && collectors.length === 0)) {
    return null;
  }
  const month = /^\d{4}-\d{2}$/.test(boards.month || '')
    ? intl.formatDate(`${boards.month}-15T12:00:00Z`, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : null;

  return (
    <section id="leaderboards" className={css.root} aria-labelledby="leaderboards-title">
      <h2 id="leaderboards-title" className={css.title}>
        <FormattedMessage id="HeroDrop.leaderboards.title" />
      </h2>
      <p className={css.lead}>
        {month ? (
          <FormattedMessage id="HeroDrop.leaderboards.lead" values={{ month }} />
        ) : (
          <FormattedMessage id="HeroDrop.leaderboards.leadNoMonth" />
        )}
      </p>
      <div className={css.boards}>
        {sellers.length > 0 ? (
          <Board id="leaderboards-sellers" titleId="HeroDrop.leaderboards.sellersTitle">
            {sellers.map((entry, i) => (
              <li key={entry.id} className={css.row}>
                <span className={css.place}>{i + 1}</span>
                <Member entry={entry} />
                <span className={css.stats}>
                  <FormattedMessage
                    id="HeroDrop.leaderboards.sales"
                    values={{ count: entry.sales }}
                  />
                  <span className={css.statsLine}>
                    {typeof entry.matchedPercent === 'number' ? (
                      <FormattedMessage
                        id="HeroDrop.leaderboards.matched"
                        values={{ percent: entry.matchedPercent }}
                      />
                    ) : (
                      <FormattedMessage id="HeroDrop.leaderboards.noReviews" />
                    )}
                  </span>
                </span>
              </li>
            ))}
          </Board>
        ) : null}
        {collectors.length > 0 ? (
          <Board id="leaderboards-collectors" titleId="HeroDrop.leaderboards.collectorsTitle">
            {collectors.map((entry, i) => (
              <li key={entry.hidden ? `hidden-${i}` : entry.id} className={css.row}>
                <span className={css.place}>{i + 1}</span>
                {entry.hidden ? <HiddenCollector /> : <Member entry={entry} />}
                <span className={css.stats}>
                  <FormattedMessage
                    id="HeroDrop.leaderboards.orders"
                    values={{ count: entry.orders }}
                  />
                </span>
              </li>
            ))}
          </Board>
        ) : null}
      </div>
      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.leaderboards.footnote" />
      </p>
    </section>
  );
};

export default MonthlyLeaderboards;
