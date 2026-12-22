import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getJson, postJson } from '../../util/capeswapOneTap';

import { LayoutSingleColumn, Page, NamedLink } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import FirstsQueues from './FirstsQueues';
import GrowthQueues from './GrowthQueues';
import CartReminderCard from './CartReminderCard';
import LateShippingCard from './LateShippingCard';
import DisputePhotosCard from './DisputePhotosCard';
import BuyerPauseCard from './BuyerPauseCard';
import LabelsTestCard from './LabelsTestCard';
import ListingReportsQueue from './ListingReportsQueue';
import PhotoProofQueue from './PhotoProofQueue';
import ProtectionQueue from './ProtectionQueue';
import BansCard from './BansCard';
import SafetyQueues from './SafetyQueues';
import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap admin page (/admin, and its earlier address /admin/review). Only for the user IDs
 * in the server's ADMIN_USER_IDS: the server checks it for every request, so this page shows
 * nothing to anyone else.
 *
 * First, every listing waiting for review, with the reason: flagged by Photo proof (when the
 * AI wasn't sure), the reused photo catcher, the knockoff word check or the Too-good-to-be-true
 * check ("Price far below retail."), newest first, with two buttons each: Approve (clear the
 * flag and open the listing again) and Keep closed (with a reason). Then Photo proof photos
 * waiting for review (PhotoProofQueue.js), with Approve and Reject photo. Then the other sections:
 * flagged messages, reports, verified link requests and founding sellers (SafetyQueues.js),
 * reported listings (ListingReportsQueue.js) and the 20 Firsts queues (FirstsQueues.js).
 */

const KINDS = [
  'knockoff',
  'snap-knockoff',
  'photo-proof',
  'photo-reuse',
  'low-price',
  'account-check',
];

const formatDate = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

const formatUsd = (intl, usd) =>
  intl.formatNumber(usd || 0, { style: 'currency', currency: 'USD', minimumFractionDigits: 2 });

const Photos = ({ photos, title }) =>
  photos && photos.length > 0 ? (
    <ul className={css.photos}>
      {photos.slice(0, 6).map((p, i) =>
        p.url ? (
          <li key={p.id || i} className={css.photo}>
            <img src={p.url} alt={title} loading="lazy" />
          </li>
        ) : null
      )}
    </ul>
  ) : null;

const ListingBlock = ({ listing, label }) => (
  <div className={css.listingBlock}>
    {label ? <p className={css.blockLabel}>{label}</p> : null}
    <NamedLink className={css.listingTitle} name="ListingPageCanonical" params={{ id: listing.id }}>
      {listing.title || listing.id}
    </NamedLink>
    <p className={css.meta}>
      {listing.authorName ? (
        <FormattedMessage id="HeroDrop.review.seller" values={{ name: listing.authorName }} />
      ) : null}{' '}
      <FormattedMessage id={`HeroDrop.review.state.${listing.state || 'unknown'}`} />
    </p>
    <Photos photos={listing.photos} title={listing.title} />
  </div>
);

const ReviewItem = props => {
  const { item, onDecide, busy } = props;
  const intl = useIntl();
  const [reason, setReason] = useState('');
  const { listing, review, others } = item;
  const kinds = [...new Set(review.flags.map(f => f.kind))].filter(k => KINDS.includes(k));
  const reasonId = `review-reason-${listing.id}`;
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          {kinds.map(kind => (
            <li key={kind} className={css.kind}>
              <FormattedMessage id={`HeroDrop.review.kind.${kind}`} />
            </li>
          ))}
        </ul>
        <span className={css.date}>{formatDate(intl, item.newestAt)}</span>
      </div>
      <ul className={css.reasons}>
        {review.flags.map((f, i) => (
          <li key={`${f.kind}-${i}`}>
            {f.reason}
            {f.kind === 'low-price' && f.price && f.retail ? (
              <span className={css.words}>
                {' '}
                <FormattedMessage
                  id="HeroDrop.safety.lowPrice.adminPrices"
                  values={{
                    price: formatUsd(intl, f.price / 100),
                    retail: formatUsd(intl, f.retail / 100),
                  }}
                />
              </span>
            ) : null}
            {f.words && f.words.length > 0 ? (
              <span className={css.words}>
                {' '}
                <FormattedMessage
                  id="HeroDrop.review.words"
                  values={{ words: f.words.join(', ') }}
                />
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <div className={others.length > 0 ? css.sideBySide : null}>
        <ListingBlock
          listing={listing}
          label={
            others.length > 0 ? intl.formatMessage({ id: 'HeroDrop.review.thisListing' }) : null
          }
        />
        {others.map(other => (
          <ListingBlock
            key={other.id}
            listing={other}
            label={intl.formatMessage({ id: 'HeroDrop.review.otherListing' })}
          />
        ))}
      </div>
      <label className={oneTap.fieldLabel} htmlFor={reasonId}>
        <FormattedMessage id="HeroDrop.review.reasonLabel" />
      </label>
      <input
        id={reasonId}
        className={oneTap.textInput}
        value={reason}
        maxLength={300}
        onChange={e => setReason(e.target.value)}
        placeholder={intl.formatMessage({ id: 'HeroDrop.review.reasonPlaceholder' })}
      />
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide('approve', listing.id)}>
          <FormattedMessage id="HeroDrop.review.approve" />
        </PillButton>
        <PillButton
          variant="secondary"
          disabled={busy}
          onClick={() => onDecide('keep-closed', listing.id, reason)}
        >
          <FormattedMessage id="HeroDrop.review.keepClosed" />
        </PillButton>
      </Actions>
      <p className={css.help}>
        <FormattedMessage
          id={
            kinds.includes('photo-proof')
              ? 'HeroDrop.review.helpProof'
              : kinds.includes('photo-reuse') && !review.closedByReview
              ? 'HeroDrop.review.helpReuse'
              : 'HeroDrop.review.helpClosed'
          }
        />
      </p>
    </OneTapCard>
  );
};

const CapeSwapReviewPage = () => {
  const intl = useIntl();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState([]);
  const [error, setError] = useState(null);

  const load = useCallback(fresh => {
    getJson('/api/capeswap/review', fresh ? { fresh: 1 } : {}).then(result => {
      setData({ loading: false, ...result });
    });
  }, []);

  useEffect(() => {
    load(false);
  }, [load]);

  const onDecide = (action, listingId, reason) => {
    setBusy(listingId);
    setError(null);
    postJson(`/api/capeswap/review/${action}`, { listingId, reason }).then(result => {
      setBusy(null);
      if (result.ok) {
        setDone(prev => [...prev, { listingId, action }]);
        load(true);
      } else {
        setError(result.error || 'failed');
      }
    });
  };

  const title = intl.formatMessage({ id: 'HeroDrop.review.pageTitle' });
  const isProofAction = action => action.startsWith('proof-');
  const items = (data.items || []).filter(
    i => !done.some(d => d.listingId === i.listing.id && !isProofAction(d.action))
  );
  const proofs = (data.proofs || []).filter(
    p => !done.some(d => d.listingId === p.listing.id && isProofAction(d.action))
  );

  let body;
  if (data.loading) {
    body = <StatusLine>{intl.formatMessage({ id: 'HeroDrop.review.loading' })}</StatusLine>;
  } else if (data.status === 401 || data.status === 403 || data.ok === false) {
    body = (
      <OneTapCard tone="tile">
        <p className={css.notAllowed}>
          <FormattedMessage
            id={
              data.status === 401 || data.status === 403
                ? 'HeroDrop.review.notAllowed'
                : 'HeroDrop.review.failed'
            }
          />
        </p>
      </OneTapCard>
    );
  } else {
    body = (
      <>
        {/* CapeSwap Build 8: the switches of the checkout, Price Check, offers and alerts job */}
        <p className={css.switchesLine}>
          <NamedLink name="CapeSwapSwitchesPage" className={css.switchesLink}>
            <FormattedMessage id="HeroDrop.switches.adminLink" />
          </NamedLink>
        </p>
        {/* CapeSwap sealed item protection: open claims and returns */}
        <p className={css.switchesLine}>
          <NamedLink name="CapeSwapClaimsAdminPage" className={css.switchesLink}>
            <FormattedMessage id="CapeSwapSealed.admin.adminLink" />
          </NamedLink>
        </p>
        {data.aiToday ? (
          <p className={css.spend}>
            <FormattedMessage
              id="HeroDrop.review.aiToday"
              values={{
                spent: formatUsd(intl, data.aiToday.usd),
                budget: formatUsd(intl, data.aiToday.budgetUsd),
                calls: data.aiToday.calls,
              }}
            />
          </p>
        ) : null}
        {data.setupNeeded ? (
          <OneTapCard tone="cream">
            <FormattedMessage id="HeroDrop.review.setupNeeded" />
          </OneTapCard>
        ) : null}
        {done.length > 0 ? (
          <StatusLine>
            <FormattedMessage id="HeroDrop.review.doneCount" values={{ count: done.length }} />
          </StatusLine>
        ) : null}
        {error ? (
          <StatusLine error>
            <FormattedMessage id="HeroDrop.review.actionFailed" />
          </StatusLine>
        ) : null}
        <h2 className={css.firstsTitle}>
          <FormattedMessage id="HeroDrop.review.listingsTitle" />
        </h2>
        {items.length > 0 ? (
          <ul className={css.list}>
            {items.map(item => (
              <ReviewItem
                key={item.listing.id}
                item={item}
                busy={busy === item.listing.id}
                onDecide={onDecide}
              />
            ))}
          </ul>
        ) : (
          <OneTapCard tone="tile">
            <FormattedMessage id="HeroDrop.review.empty" />
          </OneTapCard>
        )}
        <PhotoProofQueue proofs={proofs} onDecide={onDecide} busyId={busy} />
        <OneTapCard
          title={intl.formatMessage({ id: 'HeroDrop.review.falseAlarmsTitle' })}
          intro={intl.formatMessage({ id: 'HeroDrop.review.falseAlarmsIntro' })}
        >
          {(data.falseAlarms || []).length > 0 ? (
            <ul className={css.falseAlarms}>
              {data.falseAlarms.map((f, i) => (
                <li key={`${f.listingId}-${i}`}>
                  <strong>{(f.words || []).join(', ') || '—'}</strong> · {f.title} ·{' '}
                  {formatDate(intl, f.decidedAt)}
                </li>
              ))}
            </ul>
          ) : (
            <p className={css.meta}>
              <FormattedMessage id="HeroDrop.review.noFalseAlarms" />
            </p>
          )}
        </OneTapCard>
      </>
    );
  }

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.review.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="HeroDrop.review.intro" />
            </p>
          </header>
          {body}
          {/* CapeSwap protection suite: bank disputes, weight and factory stamp mismatches */}
          <ProtectionQueue />
          {/* CapeSwap protection suite 4.1: banned accounts, and accounts that match one */}
          <BansCard />
          {/* CapeSwap 22 features: flagged messages, reports, link requests, founding sellers */}
          <SafetyQueues />
          {/* CapeSwap (fix #42): listings members reported with "Report this listing" */}
          <ListingReportsQueue />
          {/* CapeSwap 20 Firsts: Mature flags, Edition duplicates, Receipts, Return mismatches */}
          <FirstsQueues />
          {/* CapeSwap 22 features, Batch 3: seller invite numbers and creator codes */}
          <GrowthQueues />
          {/* CapeSwap Cart reminder email (22 features, 11) */}
          <CartReminderCard />
          {/* CapeSwap seller reliability, Build 1: late orders and seller pauses */}
          <LateShippingCard />
          {/* CapeSwap new 12 (9): the photos a buyer added to "Report a problem" */}
          <DisputePhotosCard />
          {/* CapeSwap new 12 (10): "buyer at fault" marks and the buyer pause (the Terms, 13.4) */}
          <BuyerPauseCard />
          {/* CapeSwap labels (test mode): ready or not, and test tracking (Build 5) */}
          <LabelsTestCard />
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapReviewPage;
