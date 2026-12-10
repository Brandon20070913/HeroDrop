import React, { useCallback, useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';

import { NamedLink } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap "Reported listings" (fix #42): the queue on /admin/review for "Report this listing".
 * One card per listing: the reasons with how many reports each, the listing, and two buttons:
 * Dismiss (clear the reports, the listing stays as it is) and Close listing. The server checks
 * ADMIN_EMAILS for every request; nothing shows for anyone else.
 */

const REASONS = ['counterfeit', 'copied-photos', 'wrong-item', 'mature-not-marked', 'other'];
// The reasons of Block and report (22 features, 5), which shares 'other' with the list above
const SAFETY_REASONS = ['fake-or-bootleg', 'scam', 'rude-or-abusive', 'offensive-photo'];

const formatDate = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

const ReportRow = ({ item, busy, onDecide }) => {
  const intl = useIntl();
  const { listing } = item;
  return (
    <OneTapCard as="li" className={css.item}>
      <ul className={css.kinds}>
        {SAFETY_REASONS.filter(r => item.reasons?.[r]).map(r => (
          <li key={r} className={css.kind}>
            <FormattedMessage id={`HeroDrop.safety.report.reason.${r}`} /> · {item.reasons[r]}
          </li>
        ))}
        {REASONS.filter(r => item.reasons?.[r]).map(r => (
          <li key={r} className={css.kind}>
            <FormattedMessage id={`HeroDrop.reportListing.reason.${r}`} /> · {item.reasons[r]}
          </li>
        ))}
      </ul>
      <p className={css.meta}>
        <FormattedMessage
          id="HeroDrop.review.reports.count"
          values={{
            count: item.count,
            people: item.people,
            date: formatDate(intl, item.newestAt),
          }}
        />
      </p>
      <div className={css.listingBlock}>
        <NamedLink
          className={css.listingTitle}
          name="ListingPageCanonical"
          params={{ id: listing.id }}
        >
          {listing.title || listing.id}
        </NamedLink>
        <p className={css.meta}>
          {listing.authorName ? (
            <FormattedMessage id="HeroDrop.review.seller" values={{ name: listing.authorName }} />
          ) : null}{' '}
          <FormattedMessage id={`HeroDrop.review.state.${listing.state || 'unknown'}`} />
        </p>
        {listing.photos && listing.photos.length > 0 ? (
          <ul className={css.photos}>
            {listing.photos.slice(0, 6).map((p, i) =>
              p.url ? (
                <li key={p.id || i} className={css.photo}>
                  <img src={p.url} alt={listing.title} loading="lazy" />
                </li>
              ) : null
            )}
          </ul>
        ) : null}
      </div>
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide(listing.id, 'dismiss')}>
          <FormattedMessage id="HeroDrop.review.reports.dismiss" />
        </PillButton>
        <PillButton
          variant="secondary"
          disabled={busy}
          onClick={() => onDecide(listing.id, 'close')}
        >
          <FormattedMessage id="HeroDrop.review.reports.close" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

/**
 * @component
 * @returns {JSX.Element|null} the queue, or nothing for someone who isn't an admin
 */
const ListingReportsQueue = () => {
  const intl = useIntl();
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(false);

  const load = useCallback(fresh => {
    firstsFetch(`/api/capeswap/listing-reports${fresh ? '?fresh=1' : ''}`).then(result => {
      setData({ loading: false, ...result });
    });
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const onDecide = (listingId, action) => {
    setBusy(listingId);
    setError(false);
    firstsFetch('/api/capeswap/listing-reports/decide', { listingId, action }).then(result => {
      setBusy(null);
      if (result.ok) {
        load(true);
      } else {
        setError(true);
      }
    });
  };

  if (data.loading || !data.ok) {
    return null;
  }
  const items = data.items || [];
  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.review.reports.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.review.reports.intro' })}
    >
      {error ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.review.reports.failed" />
        </StatusLine>
      ) : null}
      {items.length > 0 ? (
        <ul className={css.list}>
          {items.map(item => (
            <ReportRow
              key={item.listing.id}
              item={item}
              busy={busy === item.listing.id}
              onDecide={onDecide}
            />
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.review.reports.empty" />
        </p>
      )}
    </OneTapCard>
  );
};

export default ListingReportsQueue;
