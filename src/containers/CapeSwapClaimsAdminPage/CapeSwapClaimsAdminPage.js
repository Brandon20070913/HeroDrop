import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useHistory } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { adminDecideClaim, adminLookNow, fetchAdminClaims } from '../../util/capeswapSealed';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { createResourceLocatorString } from '../../util/routes';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import {
  LinkButton,
  OneTapCard,
  PillButton,
  StatusLine,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import {
  LockedNumbersCard,
  WeightList,
  WeightWarning,
} from '../../components/CapeSwapAntiScam/AntiScamParts';

import {
  StampCompare,
  Warning,
  WeightAuditWarning,
} from '../../components/CapeSwapProtection/OrderProtectionParts';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapClaimsAdminPage.module.css';

// What an admin can do in each state (the server's ADMIN_ACTIONS decides; this only shows the
// buttons). 'claimsOnly': orders placed under the new rules only.
const ACTIONS = {
  disputed: [
    { id: 'approve-return', claimsOnly: true },
    { id: 'deny' },
    { id: 'refund-no-return' },
  ],
  'return-label-due': [{ id: 'label-ready' }],
  'return-shipped': [{ id: 'return-delivered', weighs: true }],
  'return-review': [{ id: 'deny-swap' }, { id: 'refund-after-return', weighs: true }],
};
// Protection suite 3.3: while a return is stopped for its weight, this takes the place of the
// steps that lead to a refund
const CLEAR_WEIGHT = { id: 'clear-weight' };

// The refusals the page explains (CapeSwapSealed.admin.problem.*)
const PROBLEMS = [
  'label-needed',
  'not-open',
  'old-order',
  'stamp-needed',
  'bank-dispute',
  'weight-mismatch',
];

const money = (intl, payin) =>
  payin && Number.isInteger(payin.amount)
    ? intl.formatNumber(payin.amount / 100, {
        style: 'currency',
        currency: payin.currency || 'USD',
      })
    : '';

const when = (intl, iso) =>
  iso
    ? intl.formatDate(new Date(iso), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

const OutLink = ({ href, children }) =>
  href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className={css.link}>
      {children}
    </a>
  ) : null;

// The buyer's photos from the claim form (the "Report a problem" photos), asked for on a click
const BuyerPhotos = ({ transactionId }) => {
  const [answer, setAnswer] = useState(null);
  if (!answer) {
    return (
      <LinkButton
        onClick={() => {
          setAnswer({ loading: true });
          firstsFetch(
            `/api/capeswap/dispute-photos?transactionId=${encodeURIComponent(transactionId)}`
          ).then(got => setAnswer(got));
        }}
      >
        <FormattedMessage id="CapeSwapSealed.admin.buyerPhotos" />
      </LinkButton>
    );
  }
  if (answer.loading) {
    return <StatusLine>…</StatusLine>;
  }
  const photos = Array.isArray(answer.photos) ? answer.photos : [];
  if (!answer.ok || photos.length === 0) {
    return (
      <p className={css.line}>
        <FormattedMessage id="CapeSwapSealed.admin.noBuyerPhotos" />
      </p>
    );
  }
  return (
    <div className={css.photos}>
      {photos.map((p, i) => (
        <a key={p.url || i} href={p.url} target="_blank" rel="noopener noreferrer">
          <img src={p.url} alt="" className={css.photo} />
        </a>
      ))}
    </div>
  );
};

const Evidence = ({ claim }) => {
  const intl = useIntl();
  const e = claim.evidence || {};
  const box = e.boxPhotos || {};
  const savedBox = (box.slots || []).filter(s => s.saved && s.url);
  return (
    <div className={css.evidence}>
      <p className={css.line}>
        <strong>
          <FormattedMessage id="CapeSwapSealed.admin.reason" />
        </strong>{' '}
        {claim.disputeReasonType ? `[${claim.disputeReasonType}] ` : ''}
        {claim.disputeReason}
      </p>
      <p className={css.line}>
        <FormattedMessage
          id={e.sealed ? 'CapeSwapSealed.admin.sealedYes' : 'CapeSwapSealed.admin.sealedNo'}
        />
        {e.sealedAck?.checkedAt ? (
          <>
            {' '}
            <FormattedMessage
              id="CapeSwapSealed.admin.ackAt"
              values={{ at: when(intl, e.sealedAck.checkedAt) }}
            />
          </>
        ) : null}
        {!e.isClaimsOrder ? (
          <>
            {' '}
            <FormattedMessage id="CapeSwapSealed.admin.oldRules" />
          </>
        ) : null}
      </p>
      {e.claim?.videoUrl ? (
        <p className={css.line}>
          <OutLink href={e.claim.videoUrl}>
            <FormattedMessage id="CapeSwapSealed.admin.unboxingVideo" />
          </OutLink>
        </p>
      ) : null}
      {e.antiSwap && e.videoRequired && !e.sealed ? (
        <p className={css.line}>
          <FormattedMessage id="CapeSwapAntiSwap.admin.valueRule" />
        </p>
      ) : null}
      {e.claim?.refused?.length ? (
        <p className={css.line}>
          <FormattedMessage
            id="CapeSwapSealed.admin.refusedBefore"
            values={{ count: e.claim.refused.length }}
          />
        </p>
      ) : null}
      {/* Anti-scam layers 1 and 2: the weights and the numbers frozen at checkout, beside the
          buyer's photos */}
      <WeightAuditWarning audit={e.weightAudit} state={e.claimState} />
      <WeightWarning weights={e.weights} />
      {/* Protection suite 2.2: the factory stamp before shipping and before the return */}
      {e.returnStamp && !e.returnStamp.saved ? (
        <p className={css.line}>
          <FormattedMessage id="CapeSwapProtection.admin.stampWaiting" />
        </p>
      ) : (
        <StampCompare stamp={e.returnStamp} />
      )}
      <BuyerPhotos transactionId={claim.id} />
      <LockedNumbersCard numbers={e.lockedNumbers} noteId="CapeSwapAntiScam.numbers.adminNote" />
      <WeightList weights={e.weights} />
      {savedBox.length > 0 ? (
        <>
          <p className={css.line}>
            <strong>
              <FormattedMessage id="CapeSwapSealed.admin.boxPhotos" />
            </strong>
            {box.sticker ? (
              <>
                {' '}
                <FormattedMessage
                  id="CapeSwapSealed.box.stickerShown"
                  values={{ sticker: box.sticker }}
                />
              </>
            ) : null}
          </p>
          <div className={css.photos}>
            {savedBox.map(s => (
              <a key={s.slot} href={s.url} target="_blank" rel="noopener noreferrer">
                <img
                  src={s.url}
                  alt={intl.formatMessage({ id: `CapeSwapSealed.box.slot.${s.slot}` })}
                  className={css.photo}
                />
              </a>
            ))}
          </div>
        </>
      ) : null}
      {(e.packingPhotos?.slots || []).some(s => s.saved && s.url) ? (
        <>
          <p className={css.line}>
            <strong>
              <FormattedMessage id="CapeSwapAntiSwap.admin.packingPhotos" />
            </strong>
            {e.packingPhotos.tag ? (
              <>
                {' '}
                <FormattedMessage
                  id="CapeSwapAntiSwap.packing.tagShown"
                  values={{ tag: e.packingPhotos.tag }}
                />
              </>
            ) : null}
          </p>
          <div className={css.photos}>
            {e.packingPhotos.slots
              .filter(s => s.saved && s.url)
              .map(s => (
                <a key={s.slot} href={s.url} target="_blank" rel="noopener noreferrer">
                  <img
                    src={s.url}
                    alt={intl.formatMessage({ id: `CapeSwapAntiSwap.packing.slot.${s.slot}` })}
                    className={css.photo}
                  />
                </a>
              ))}
          </div>
        </>
      ) : null}
      {e.returnLabel?.url ? (
        <p className={css.line}>
          <OutLink href={e.returnLabel.url}>
            <FormattedMessage id="CapeSwapSealed.admin.returnLabel" />
          </OutLink>
          {e.returnLabel.capeswap ? (
            <>
              {' '}
              <FormattedMessage
                id="CapeSwapAntiScam.admin.capeswapLabel"
                values={{
                  carrier: `${e.returnLabel.capeswap.carrier || ''}`.toUpperCase(),
                  number: e.returnLabel.capeswap.trackingNumber || '',
                  test: e.returnLabel.capeswap.test ? 'yes' : 'no',
                }}
              />
            </>
          ) : null}
        </p>
      ) : null}
      {e.returnTracking ? (
        <p className={css.line}>
          <FormattedMessage
            id="CapeSwapSealed.admin.returnTracking"
            values={{ carrier: e.returnTracking.carrier, number: e.returnTracking.number }}
          />
        </p>
      ) : null}
      {e.returnCheck ? (
        <>
          <p className={css.line}>
            <FormattedMessage
              id={
                e.returnCheck.matches === false
                  ? 'CapeSwapSealed.admin.checkNotMatch'
                  : 'CapeSwapSealed.admin.checkMatch'
              }
            />
            {e.returnCheck.note ? ` "${e.returnCheck.note}"` : ''}
          </p>
          {e.returnCheck.videoUrl ? (
            <p className={css.line}>
              <OutLink href={e.returnCheck.videoUrl}>
                <FormattedMessage id="CapeSwapSealed.admin.checkVideo" />
              </OutLink>
            </p>
          ) : null}
          {(e.returnCheck.photos || []).length > 0 ? (
            <div className={css.photos}>
              {e.returnCheck.photos.map((p, i) => (
                <a key={p.url || i} href={p.url} target="_blank" rel="noopener noreferrer">
                  <img src={p.url} alt="" className={css.photo} />
                </a>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
};

const ClaimCard = ({ claim, onDone }) => {
  const intl = useIntl();
  const [pending, setPending] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const state = claim.evidence?.claimState || 'disputed';
  // Protection suite 2.3: while the bank decides (and after it refunded), nothing is decided here
  const dispute = claim.evidence?.chargeback;
  const weightHeld = !!claim.evidence?.weightAudit?.held;
  const actions = dispute?.frozen
    ? []
    : [...(weightHeld ? [CLEAR_WEIGHT] : []), ...(ACTIONS[state] || [])].filter(
        a => (!a.claimsOnly || claim.evidence?.isClaimsOrder) && !(a.weighs && weightHeld)
      );
  const titleId = `claim-${claim.id}`;
  const decide = () => {
    setBusy(true);
    setProblem(null);
    adminDecideClaim({ transactionId: claim.id, action: pending, note }).then(got => {
      setBusy(false);
      if (got?.ok) {
        setPending(null);
        onDone();
      } else {
        setProblem(got?.reason || got?.error || 'failed');
      }
    });
  };
  return (
    <li className={css.item}>
      <OneTapCard as="article" aria-labelledby={titleId}>
        <div className={css.head}>
          <h2 id={titleId} className={css.name}>
            {claim.title}
          </h2>
          <p className={css.state}>
            <FormattedMessage id={`CapeSwapSealed.admin.state.${state}`} />
          </p>
        </div>
        <p className={css.line}>
          <FormattedMessage
            id="CapeSwapSealed.admin.who"
            values={{
              buyer: claim.buyer?.name || '',
              seller: claim.seller?.name || '',
              total: money(intl, claim.payin),
              since: when(intl, claim.evidence?.lastTransitionedAt),
            }}
          />{' '}
          <code className={css.code}>{claim.id}</code>
        </p>
        {dispute?.frozen ? (
          <Warning titleId="CapeSwapProtection.admin.frozen.title">
            <FormattedMessage id={`CapeSwapProtection.admin.stage.${dispute.stage}`} />{' '}
            <NamedLink
              name="CapeSwapDisputePackPage"
              params={{ id: claim.id }}
              className={css.link}
            >
              <FormattedMessage id="CapeSwapProtection.admin.openPack" />
            </NamedLink>
          </Warning>
        ) : null}
        <Evidence claim={claim} />
        {claim.evidence?.antiSwap ? (
          <p className={css.line}>
            <NamedLink
              name="CapeSwapEvidenceBundlePage"
              params={{ id: claim.id }}
              className={css.link}
            >
              <FormattedMessage id="CapeSwapAntiSwap.admin.bundleLink" />
            </NamedLink>
          </p>
        ) : null}
        {actions.length > 0 ? (
          <div className={css.actions}>
            {pending ? (
              <>
                <label className={css.noteLabel} htmlFor={`${titleId}-note`}>
                  <FormattedMessage id="CapeSwapSealed.admin.noteLabel" />
                </label>
                <textarea
                  id={`${titleId}-note`}
                  className={css.note}
                  value={note}
                  maxLength={500}
                  onChange={ev => setNote(ev.target.value)}
                />
                <p className={css.line}>
                  <FormattedMessage id={`CapeSwapSealed.admin.confirm.${pending}`} />
                </p>
                <div className={css.buttons}>
                  <PillButton disabled={busy} onClick={decide}>
                    <FormattedMessage id="CapeSwapSealed.admin.confirmButton" />
                  </PillButton>
                  <PillButton variant="secondary" disabled={busy} onClick={() => setPending(null)}>
                    <FormattedMessage id="CapeSwapSealed.admin.cancelButton" />
                  </PillButton>
                </div>
              </>
            ) : (
              <div className={css.buttons}>
                {actions.map(a => (
                  <PillButton key={a.id} variant="secondary" small onClick={() => setPending(a.id)}>
                    <FormattedMessage id={`CapeSwapSealed.admin.action.${a.id}`} />
                  </PillButton>
                ))}
              </div>
            )}
            {problem ? (
              <StatusLine error role="alert">
                <FormattedMessage
                  id={`CapeSwapSealed.admin.problem.${
                    PROBLEMS.includes(problem) ? problem : 'failed'
                  }`}
                />
              </StatusLine>
            ) : null}
          </div>
        ) : null}
      </OneTapCard>
    </li>
  );
};

// Anti-swap round 2, gap 4: a chargeback can come on any order, claim or not, so an admin can
// open the evidence page by order ID
const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OpenBundleForm = () => {
  const history = useHistory();
  const routes = useRouteConfiguration();
  const [value, setValue] = useState('');
  const [bad, setBad] = useState(false);
  const onSubmit = e => {
    e.preventDefault();
    const id = value.trim();
    if (!ORDER_ID.test(id)) {
      setBad(true);
      return;
    }
    history.push(createResourceLocatorString('CapeSwapEvidenceBundlePage', routes, { id }, {}));
  };
  return (
    <form className={css.openForm} onSubmit={onSubmit}>
      <label className={css.noteLabel} htmlFor="capeswap-open-bundle">
        <FormattedMessage id="CapeSwapAntiSwap.admin.openLabel" />
      </label>
      <div className={css.buttons}>
        <input
          id="capeswap-open-bundle"
          className={css.openInput}
          type="text"
          value={value}
          onChange={e => {
            setValue(e.target.value);
            setBad(false);
          }}
          aria-invalid={bad ? 'true' : undefined}
        />
        <PillButton type="submit" variant="secondary" small>
          <FormattedMessage id="CapeSwapAntiSwap.admin.openButton" />
        </PillButton>
      </div>
      {bad ? (
        <StatusLine error role="alert">
          <FormattedMessage id="CapeSwapAntiSwap.admin.openBad" />
        </StatusLine>
      ) : null}
    </form>
  );
};

/**
 * CapeSwap sealed item protection (Fix 3): every open claim and return, with its evidence, for
 * the site's admins (/admin/claims). The server checks ADMIN_USER_IDS for every request and
 * runs each decision; this page only shows and asks.
 *
 * @component
 * @returns {JSX.Element}
 */
const CapeSwapClaimsAdminPage = () => {
  const intl = useIntl();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [data, setData] = useState({ loading: true });
  const [looked, setLooked] = useState(null);

  const load = useCallback(() => {
    setData(current => ({ ...current, loading: true }));
    fetchAdminClaims().then(got => setData({ loading: false, ...got }));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const claims = Array.isArray(data.claims) ? data.claims : [];
  let body;
  if (data.loading && claims.length === 0) {
    body = <StatusLine>{intl.formatMessage({ id: 'HeroDrop.review.loading' })}</StatusLine>;
  } else if (data.status === 401 || data.status === 403) {
    body = (
      <OneTapCard tone="tile">
        <p className={css.line}>
          <FormattedMessage id="HeroDrop.review.notAllowed" />
        </p>
      </OneTapCard>
    );
  } else if (!data.ok) {
    body = (
      <OneTapCard tone="tile">
        <p className={css.line}>
          <FormattedMessage
            id={data.status === 404 ? 'CapeSwapSealed.admin.off' : 'CapeSwapSealed.admin.failed'}
          />
        </p>
      </OneTapCard>
    );
  } else {
    body = (
      <>
        <div className={css.buttons}>
          <PillButton variant="secondary" small onClick={load}>
            <FormattedMessage id="CapeSwapSealed.admin.reload" />
          </PillButton>
          <PillButton
            variant="quiet"
            small
            onClick={() =>
              adminLookNow().then(got => {
                setLooked(got?.ok ? 'done' : 'failed');
                load();
              })
            }
          >
            <FormattedMessage id="CapeSwapSealed.admin.lookNow" />
          </PillButton>
          {looked ? (
            <StatusLine role="status">
              <FormattedMessage id={`CapeSwapSealed.admin.looked.${looked}`} />
            </StatusLine>
          ) : null}
        </div>
        {data.antiSwap ? <OpenBundleForm /> : null}
        {claims.length === 0 ? (
          <OneTapCard tone="cream">
            <p className={css.line}>
              <FormattedMessage id="CapeSwapSealed.admin.none" />
            </p>
          </OneTapCard>
        ) : (
          <ol className={css.list}>
            {claims.map(claim => (
              <ClaimCard key={claim.id} claim={claim} onDone={load} />
            ))}
          </ol>
        )}
      </>
    );
  }

  return (
    <Page
      title={intl.formatMessage({ id: 'CapeSwapSealed.admin.pageTitle' })}
      scrollingDisabled={scrollingDisabled}
      noIndex
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="CapeSwapSealed.admin.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="CapeSwapSealed.admin.intro" />
            </p>
          </header>
          {body}
          <p className={css.line}>
            <NamedLink name="CapeSwapAdminPage" className={css.link}>
              <FormattedMessage id="HeroDrop.switches.back" />
            </NamedLink>
          </p>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapClaimsAdminPage;
