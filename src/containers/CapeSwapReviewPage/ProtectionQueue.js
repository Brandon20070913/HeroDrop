import React, { useCallback, useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { dateOf, dollarsOf, useProtection } from '../../util/capeswapProtection';

import { NamedLink } from '../../components';
import { OneTapCard, PillButton, StatusLine } from '../../components/CapeSwapOneTap/CapeSwapOneTap';
import {
  StampCompare,
  WeightAuditWarning,
} from '../../components/CapeSwapProtection/OrderProtectionParts';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap protection suite: what waits for a person, on the admin page. Bank disputes, returns
 * whose weight is off, and factory stamps that differ or couldn't be compared. With labels-only
 * shipping on, also the form that lets one order ship on another label. Listings
 * that were held are in the queue at the top of the page, with their reason.
 *
 * Shows while at least one order part of the suite is on. The server checks ADMIN_USER_IDS for
 * every request.
 */

const ORDER_PARTS = ['chargebacks', 'lotCode', 'weightAudit', 'labelsOnly'];
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const Queue = ({ title, empty, children }) => (
  <section aria-label={title}>
    <h3 className={css.listingTitle}>{title}</h3>
    {React.Children.count(children) > 0 ? (
      <ul className={css.founders}>{children}</ul>
    ) : (
      <p className={css.meta}>{empty}</p>
    )}
  </section>
);

const DisputeRow = ({ dispute }) => {
  const intl = useIntl();
  const { transactionId, stage, amount, currency, dueBy, sent, title } = dispute;
  return (
    <li className={css.founder}>
      <span>
        <strong>{title || dispute.id}</strong> · {dollarsOf(intl, amount, currency)} ·{' '}
        <FormattedMessage id={`CapeSwapProtection.admin.stage.${stage}`} />{' '}
        {stage === 'answer' && dueBy ? (
          <FormattedMessage
            id="CapeSwapProtection.admin.dueBy"
            values={{ date: dateOf(intl, dueBy) }}
          />
        ) : null}{' '}
        {sent?.submitted ? <FormattedMessage id="CapeSwapProtection.admin.sentAlready" /> : null}
        {!transactionId ? <FormattedMessage id="CapeSwapProtection.admin.noOrder" /> : null}
      </span>
      {transactionId ? (
        <NamedLink
          className={css.listingTitle}
          name="CapeSwapDisputePackPage"
          params={{ id: transactionId }}
        >
          <FormattedMessage id="CapeSwapProtection.admin.openPack" />
        </NamedLink>
      ) : null}
    </li>
  );
};

const ClaimLink = ({ row }) => (
  <p className={css.meta}>
    <strong>{row.title || row.id}</strong> ·{' '}
    <NamedLink name="CapeSwapClaimsAdminPage">
      <FormattedMessage id="CapeSwapProtection.admin.openClaims" />
    </NamedLink>
  </p>
);

/**
 * Phase 3.1: an order no CapeSwap label can be made for (too big, say) may ship on another one.
 */
const OwnLabelForm = () => {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null); // 'bad', 'failed', 'allowed' or 'removed'
  const send = allow => {
    const transactionId = value.trim();
    if (!ORDER_ID.test(transactionId)) {
      setAnswer('bad');
      return;
    }
    setBusy(true);
    setAnswer(null);
    firstsFetch('/api/capeswap/admin/protection/own-label', { transactionId, allow }).then(got => {
      setBusy(false);
      setAnswer(got.ok ? (allow ? 'allowed' : 'removed') : 'failed');
    });
  };
  const wrong = answer === 'bad' || answer === 'failed';
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        send(true);
      }}
    >
      <label className={css.listingTitle} htmlFor="capeswap-own-label">
        <FormattedMessage id="CapeSwapProtection.admin.ownLabel.title" />
      </label>
      <p className={css.meta}>
        <FormattedMessage id="CapeSwapProtection.admin.ownLabel.intro" />
      </p>
      <input
        id="capeswap-own-label"
        type="text"
        autoComplete="off"
        value={value}
        aria-invalid={answer === 'bad' || undefined}
        onChange={e => {
          setValue(e.target.value);
          setAnswer(null);
        }}
      />
      <PillButton type="submit" variant="secondary" small disabled={busy}>
        <FormattedMessage id="CapeSwapProtection.admin.ownLabel.allow" />
      </PillButton>{' '}
      <PillButton variant="secondary" small disabled={busy} onClick={() => send(false)}>
        <FormattedMessage id="CapeSwapProtection.admin.ownLabel.remove" />
      </PillButton>
      {answer ? (
        <StatusLine error={wrong} role={wrong ? 'alert' : 'status'}>
          <FormattedMessage id={`CapeSwapProtection.admin.ownLabel.${answer}`} />
        </StatusLine>
      ) : null}
    </form>
  );
};

const ProtectionQueue = () => {
  const intl = useIntl();
  const { on } = useProtection();
  const isOn = ORDER_PARTS.some(part => on[part]);
  const [data, setData] = useState(null);
  const text = id => intl.formatMessage({ id: `CapeSwapProtection.admin.${id}` });

  const load = useCallback(() => firstsFetch('/api/capeswap/admin/protection').then(setData), []);
  useEffect(() => {
    if (isOn) {
      load();
    }
  }, [isOn, load]);

  // Nothing at all until the server says this person is on the team
  if (!isOn || !data || data.status === 401 || data.status === 403) {
    return null;
  }
  return (
    <OneTapCard title={text('title')} intro={text('intro')}>
      {!data.ok ? (
        <>
          <StatusLine error>
            <FormattedMessage id="CapeSwapProtection.admin.failed" />
          </StatusLine>
          <PillButton variant="secondary" small onClick={load}>
            <FormattedMessage id="CapeSwapProtection.admin.retry" />
          </PillButton>
        </>
      ) : (
        <>
          <Queue title={text('disputes')} empty={text('noDisputes')}>
            {(data.disputes || []).map(d => (
              <DisputeRow key={d.id} dispute={d} />
            ))}
          </Queue>
          <Queue title={text('weights')} empty={text('noWeights')}>
            {(data.weights || []).map(row => (
              <li key={row.id}>
                <ClaimLink row={row} />
                <WeightAuditWarning audit={row.weightAudit} state={row.state} />
              </li>
            ))}
          </Queue>
          <Queue title={text('stamps')} empty={text('noStamps')}>
            {(data.stamps || []).map(row => (
              <li key={row.id}>
                <ClaimLink row={row} />
                <StampCompare stamp={row.stamp} />
              </li>
            ))}
          </Queue>
          {on.labelsOnly ? <OwnLabelForm /> : null}
        </>
      )}
    </OneTapCard>
  );
};

export default ProtectionQueue;
