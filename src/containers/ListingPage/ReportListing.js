import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { LISTING_STATE_PUBLISHED } from '../../util/types';
import { firstsFetch } from '../../util/capeswapFirsts';
import configHeroDrop from '../../config/configHeroDrop';
import { Button, Modal, NamedLink } from '../../components';

import css from './ListingPage.module.css';

// The same reasons as server/api-util/capeswapListingReports.js
const REASONS = ['counterfeit', 'copied-photos', 'wrong-item', 'mature-not-marked', 'other'];

/**
 * CapeSwap "Report this listing" (fix #42): a small link at the end of every published item page
 * (not on the seller's own), opening a window with the reasons. A signed-in member's report goes
 * to the "Reported listings" queue on /admin/review (POST /api/capeswap/listing-report). Details
 * and photos come by email. Signed out, the window asks to log in or to email.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing
 * @param {boolean} props.isOwnListing
 * @param {Object?} props.currentUser
 * @param {Function} props.onManageDisableScrolling
 * @returns {JSX.Element|null}
 */
const ReportListing = props => {
  const { listing, isOwnListing, currentUser, onManageDisableScrolling } = props;
  const intl = useIntl();
  const [isOpen, setOpen] = useState(false);
  const [reason, setReason] = useState(null);
  const [status, setStatus] = useState('form');

  const listingId = listing?.id?.uuid;
  if (!listingId || isOwnListing || listing?.attributes?.state !== LISTING_STATE_PUBLISHED) {
    return null;
  }

  const email = configHeroDrop.supportEmail;
  const emailHref = `mailto:${email}?subject=${encodeURIComponent(
    intl.formatMessage({ id: 'HeroDrop.reportListing.emailSubject' }, { id: listingId })
  )}`;
  const emailLink = (
    <a className={css.reportListingEmail} href={emailHref}>
      {email}
    </a>
  );

  const openWindow = () => {
    setReason(null);
    setStatus('form');
    setOpen(true);
  };
  const send = e => {
    e.preventDefault();
    if (!reason) {
      return;
    }
    setStatus('sending');
    firstsFetch('/api/capeswap/listing-report', { listingId, reason }).then(answer => {
      setStatus(answer.ok ? 'sent' : answer.status === 401 ? 'login' : 'failed');
    });
  };

  const signedOut = !currentUser?.id || status === 'login';
  let body;
  if (signedOut) {
    body = (
      <>
        <p className={css.reportListingText}>
          <FormattedMessage
            id="HeroDrop.reportListing.logIn"
            values={{
              link: (
                <NamedLink name="LoginPage" className={css.reportListingEmail}>
                  <FormattedMessage id="HeroDrop.reportListing.logInLink" />
                </NamedLink>
              ),
            }}
          />
        </p>
        <p className={css.reportListingText}>
          <FormattedMessage id="HeroDrop.reportListing.rightsOwner" values={{ email: emailLink }} />
        </p>
      </>
    );
  } else if (status === 'sent') {
    body = (
      <p className={css.reportListingText} role="status">
        <FormattedMessage id="HeroDrop.reportListing.sent" values={{ email: emailLink }} />
      </p>
    );
  } else {
    body = (
      <form className={css.reportListingForm} onSubmit={send}>
        <fieldset className={css.reportListingReasons}>
          <legend className={css.reportListingLegend}>
            <FormattedMessage id="HeroDrop.reportListing.question" />
          </legend>
          {REASONS.map(r => (
            <label key={r} className={css.reportListingReason}>
              <input
                type="radio"
                name="capeswapReportReason"
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
              />
              <span>
                <FormattedMessage id={`HeroDrop.reportListing.reason.${r}`} />
              </span>
            </label>
          ))}
        </fieldset>
        {status === 'failed' ? (
          <p className={css.reportListingError} role="alert">
            <FormattedMessage id="HeroDrop.reportListing.failed" />
          </p>
        ) : null}
        <Button type="submit" disabled={!reason} inProgress={status === 'sending'}>
          <FormattedMessage id="HeroDrop.reportListing.send" />
        </Button>
        <p className={css.reportListingNote}>
          <FormattedMessage id="HeroDrop.reportListing.private" values={{ email: emailLink }} />
        </p>
      </form>
    );
  }

  return (
    <div className={css.reportListing}>
      <button type="button" className={css.reportListingLink} onClick={openWindow}>
        <FormattedMessage id="HeroDrop.reportListing.link" />
      </button>
      <Modal
        id="CapeSwapReportListing"
        isOpen={isOpen}
        onClose={() => setOpen(false)}
        onManageDisableScrolling={onManageDisableScrolling}
        usePortal
      >
        {isOpen ? (
          <div className={css.reportListingWindow}>
            <h2 className={css.reportListingTitle}>
              <FormattedMessage id="HeroDrop.reportListing.title" />
            </h2>
            {body}
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default ReportListing;
