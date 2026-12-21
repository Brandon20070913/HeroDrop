import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { fetchEvidenceBundle } from '../../util/capeswapSealed';
import { stepName, stripeSummaryOf } from '../../util/capeswapEvidenceBundleCore';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import { OneTapCard, PillButton, StatusLine } from '../../components/CapeSwapOneTap/CapeSwapOneTap';
import {
  LockedNumbersCard,
  WeightList,
  WeightWarning,
} from '../../components/CapeSwapAntiScam/AntiScamParts';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapEvidenceBundlePage.module.css';

const when = (intl, iso) =>
  iso
    ? intl.formatDate(new Date(iso), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

const money = (intl, m) =>
  m && Number.isInteger(m.amount)
    ? intl.formatNumber(m.amount / 100, { style: 'currency', currency: m.currency || 'USD' })
    : '';

// A photo's saved fingerprints and camera details (admins only), with a warning when it looks
// edited or made with AI
const Record = ({ record }) => {
  if (!record) {
    return null;
  }
  const o = record.original || {};
  const camera = [o.make, o.model].filter(Boolean).join(' ');
  return (
    <div className={css.record}>
      {record.looksEdited ? (
        <p className={css.warning} role="note">
          <FormattedMessage id="CapeSwapAntiSwap.bundle.looksEdited" />
        </p>
      ) : null}
      {o.c2pa ? (
        <p className={css.small}>
          <FormattedMessage id="CapeSwapAntiSwap.bundle.c2pa" />
        </p>
      ) : null}
      {o.sha256 ? (
        <p className={css.small}>
          <FormattedMessage id="CapeSwapAntiSwap.bundle.originalHash" />{' '}
          <code className={css.code}>{o.sha256}</code>
        </p>
      ) : (
        <p className={css.small}>
          <FormattedMessage id="CapeSwapAntiSwap.bundle.noOriginal" />
        </p>
      )}
      {record.received?.sha256 ? (
        <p className={css.small}>
          <FormattedMessage id="CapeSwapAntiSwap.bundle.receivedHash" />{' '}
          <code className={css.code}>{record.received.sha256}</code>
        </p>
      ) : null}
      {camera || o.software || o.takenText || o.lastModified ? (
        <p className={css.small}>
          {[
            camera,
            o.software ? `${o.software}` : null,
            o.takenText ? `taken ${o.takenText}` : null,
            o.lastModified ? `file date ${o.lastModified.slice(0, 19).replace('T', ' ')}` : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      ) : null}
    </div>
  );
};

const Photos = ({ items, label }) =>
  items.length > 0 ? (
    <ul className={css.photos}>
      {items.map((p, i) => (
        <li key={p.key || p.url || i} className={css.photoItem}>
          {p.url ? (
            <a href={p.url} target="_blank" rel="noopener noreferrer">
              <img src={p.url} alt={p.name || label} className={css.photo} />
            </a>
          ) : (
            <span className={css.noPhoto}>
              <FormattedMessage id="CapeSwapSealed.box.noLink" />
            </span>
          )}
          <p className={css.small}>
            {p.name}
            {p.at ? ` · ${p.at}` : ''}
          </p>
          <Record record={p.record} />
        </li>
      ))}
    </ul>
  ) : null;

const Section = ({ titleId, children }) => (
  <OneTapCard as="section" className={css.section}>
    <h2 className={css.sectionTitle}>
      <FormattedMessage id={titleId} />
    </h2>
    {children}
  </OneTapCard>
);

const Line = ({ children }) => <p className={css.line}>{children}</p>;

/**
 * CapeSwap anti-swap round 2, gap 4: everything CapeSwap saved about one order, on one page, for
 * answering a chargeback through Stripe (/admin/claims/evidence/:id). Admins only: the server
 * checks ADMIN_USER_IDS. Print it (or save it as a PDF from the print window), copy the plain
 * text for Stripe's form, or download the raw answer. Photo links work for 5 minutes, so the
 * page is opened when it is needed.
 *
 * @component
 * @returns {JSX.Element}
 */
const CapeSwapEvidenceBundlePage = () => {
  const intl = useIntl();
  const { id } = useParams();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [data, setData] = useState({ loading: true });
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    let live = true;
    setData({ loading: true });
    fetchEvidenceBundle(id).then(got => {
      if (live) {
        setData({ loading: false, ...got });
      }
    });
    return () => {
      live = false;
    };
  }, [id]);

  const summary = data.ok ? stripeSummaryOf(data) : '';
  const onCopy = () => {
    const done = ok => setCopied(ok ? 'done' : 'failed');
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(summary).then(() => done(true), () => done(false));
    } else {
      done(false);
    }
  };
  const onDownload = () => {
    if (typeof window === 'undefined' || !window.URL?.createObjectURL) {
      return;
    }
    const { ok, status, loading, ...rest } = data;
    const blob = new window.Blob([JSON.stringify(rest, null, 2)], { type: 'application/json' });
    const href = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = `capeswap-evidence-${id}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => window.URL.revokeObjectURL(href), 1000);
  };

  let body;
  if (data.loading) {
    body = <StatusLine>{intl.formatMessage({ id: 'HeroDrop.review.loading' })}</StatusLine>;
  } else if (data.status === 401 || data.status === 403) {
    body = (
      <OneTapCard tone="tile">
        <Line>
          <FormattedMessage id="HeroDrop.review.notAllowed" />
        </Line>
      </OneTapCard>
    );
  } else if (!data.ok) {
    body = (
      <OneTapCard tone="tile">
        <Line>
          <FormattedMessage
            id={
              data.error === 'not-found' && data.status === 404
                ? 'CapeSwapAntiSwap.bundle.notFound'
                : 'CapeSwapSealed.admin.failed'
            }
          />
        </Line>
      </OneTapCard>
    );
  } else {
    const { order, timeline = [], shipping = {}, evidence = {}, claimText = {} } = data;
    const box = evidence.boxPhotos || {};
    const packing = evidence.packingPhotos;
    const check = evidence.returnCheck;
    const slotName = (prefix, slot) => intl.formatMessage({ id: `${prefix}.${slot}` });
    const boxItems = (box.slots || [])
      .filter(s => s.saved)
      .map(s => ({
        key: s.slot,
        url: s.url,
        name: slotName('CapeSwapSealed.box.slot', s.slot),
        record: s.record,
      }));
    const packingItems = (packing?.slots || [])
      .filter(s => s.saved)
      .map(s => ({
        key: s.slot,
        url: s.url,
        name: slotName('CapeSwapAntiSwap.packing.slot', s.slot),
        at: when(intl, s.at),
        record: s.record,
      }));
    const returnItems = (check?.photos || []).map((p, i) => ({
      key: p.url || i,
      url: p.url,
      name: intl.formatMessage({ id: 'CapeSwapAntiSwap.bundle.returnPhoto' }, { n: i + 1 }),
      at: when(intl, p.at),
      record: p.record,
    }));
    const claimItems = (data.claimPhotos || []).map((p, i) => ({
      key: p.url || i,
      url: p.url,
      name: intl.formatMessage({ id: 'CapeSwapAntiSwap.bundle.claimPhoto' }, { n: i + 1 }),
      at: when(intl, p.addedAt),
      record: p.record,
    }));
    const a = shipping.address;
    body = (
      <>
        <div className={css.buttons} data-no-print>
          <PillButton small onClick={() => window.print()}>
            <FormattedMessage id="CapeSwapAntiSwap.bundle.print" />
          </PillButton>
          <PillButton small variant="secondary" onClick={onCopy}>
            <FormattedMessage id="CapeSwapAntiSwap.bundle.copy" />
          </PillButton>
          <PillButton small variant="quiet" onClick={onDownload}>
            <FormattedMessage id="CapeSwapAntiSwap.bundle.download" />
          </PillButton>
          {copied ? (
            <StatusLine role="status" error={copied === 'failed'}>
              <FormattedMessage id={`CapeSwapAntiSwap.bundle.copied.${copied}`} />
            </StatusLine>
          ) : null}
        </div>
        <p className={css.small} data-no-print>
          <FormattedMessage id="CapeSwapAntiSwap.bundle.linksExpire" />
        </p>

        <Section titleId="CapeSwapAntiSwap.bundle.orderTitle">
          <Line>
            <strong>{order.title}</strong>
          </Line>
          <Line>
            <FormattedMessage
              id="CapeSwapAntiSwap.bundle.orderLine"
              values={{
                buyer: order.buyer?.name || '',
                seller: order.seller?.name || '',
                paid: money(intl, order.payinTotal),
                placed: when(intl, order.createdAt),
              }}
            />
          </Line>
          <Line>
            <code className={css.code}>{order.id}</code>
          </Line>
          {order.signatureRule ? (
            <Line>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.signatureRule" />
            </Line>
          ) : null}
          <ol className={css.timeline}>
            {timeline.map((t, i) => (
              <li key={`${t.transition}-${i}`} className={css.small}>
                {when(intl, t.at)} · {stepName(t.transition)}
              </li>
            ))}
          </ol>
        </Section>

        <Section titleId="CapeSwapAntiSwap.bundle.beforeShipTitle">
          {boxItems.length === 0 && packingItems.length === 0 && !shipping.shipPhoto ? (
            <Line>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.noShipPhotos" />
            </Line>
          ) : null}
          <Photos items={boxItems} label="box" />
          {box.sticker ? (
            <Line>
              <FormattedMessage
                id="CapeSwapSealed.box.stickerShown"
                values={{ sticker: box.sticker }}
              />
            </Line>
          ) : null}
          <Photos items={packingItems} label="packing" />
          {packing?.tag ? (
            <Line>
              <FormattedMessage
                id="CapeSwapAntiSwap.packing.tagShown"
                values={{ tag: packing.tag }}
              />
            </Line>
          ) : null}
          {shipping.shipPhoto ? (
            <Photos
              items={[
                {
                  key: 'ship',
                  url: shipping.shipPhoto.url,
                  name: intl.formatMessage(
                    { id: 'CapeSwapAntiSwap.bundle.shipPhoto' },
                    { code: shipping.shipPhoto.code || '' }
                  ),
                  at: when(intl, shipping.shipPhoto.takenAt),
                },
              ]}
              label="parcel"
            />
          ) : null}
        </Section>

        <Section titleId="CapeSwapAntiSwap.bundle.shippingTitle">
          {a ? (
            <Line>
              {[a.name, a.line1, a.line2, a.city, a.state, a.postalCode].filter(Boolean).join(', ')}
            </Line>
          ) : null}
          {shipping.label ? (
            <Line>
              <FormattedMessage
                id="CapeSwapAntiSwap.bundle.label"
                values={{
                  carrier: shipping.label.carrier || '',
                  number: shipping.label.trackingNumber || '',
                }}
              />
            </Line>
          ) : null}
          {shipping.sellerTracking?.number ? (
            <Line>
              <FormattedMessage
                id="CapeSwapSealed.admin.returnTracking"
                values={{
                  carrier: shipping.sellerTracking.carrier || '',
                  number: shipping.sellerTracking.number,
                }}
              />
            </Line>
          ) : null}
        </Section>

        <Section titleId="CapeSwapAntiSwap.bundle.claimTitle">
          {claimText.reason || claimText.reasonType ? (
            <Line>
              {claimText.reasonType ? `[${claimText.reasonType}] ` : ''}
              {claimText.reason}
            </Line>
          ) : (
            <Line>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.noClaim" />
            </Line>
          )}
          {claimText.videoUrl ? (
            <Line>
              <a href={claimText.videoUrl} target="_blank" rel="noopener noreferrer">
                {claimText.videoUrl}
              </a>
            </Line>
          ) : null}
          <Photos items={claimItems} label="claim" />
          {/* Anti-scam layers 1 and 2 */}
          <WeightWarning weights={evidence.weights} />
          <LockedNumbersCard
            numbers={evidence.lockedNumbers}
            noteId="CapeSwapAntiScam.numbers.adminNote"
          />
          <WeightList weights={evidence.weights} />
        </Section>

        {check || evidence.returnTracking ? (
          <Section titleId="CapeSwapAntiSwap.bundle.returnTitle">
            {evidence.returnTracking ? (
              <Line>
                <FormattedMessage
                  id="CapeSwapSealed.admin.returnTracking"
                  values={{
                    carrier: evidence.returnTracking.carrier,
                    number: evidence.returnTracking.number,
                  }}
                />
              </Line>
            ) : null}
            {check ? (
              <Line>
                <FormattedMessage
                  id={
                    check.matches === false
                      ? 'CapeSwapSealed.admin.checkNotMatch'
                      : 'CapeSwapSealed.admin.checkMatch'
                  }
                />
                {check.note ? ` "${check.note}"` : ''}
              </Line>
            ) : null}
            {check?.videoUrl ? (
              <Line>
                <a href={check.videoUrl} target="_blank" rel="noopener noreferrer">
                  {check.videoUrl}
                </a>
              </Line>
            ) : null}
            <Photos items={returnItems} label="return" />
          </Section>
        ) : null}

        <Section titleId="CapeSwapAntiSwap.bundle.textTitle">
          <pre className={css.summary}>{summary}</pre>
        </Section>
      </>
    );
  }

  return (
    <Page
      title={intl.formatMessage({ id: 'CapeSwapAntiSwap.bundle.pageTitle' })}
      scrollingDisabled={scrollingDisabled}
      noIndex
    >
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.intro" />
            </p>
          </header>
          {body}
          <p className={css.line} data-no-print>
            <NamedLink name="CapeSwapClaimsAdminPage" className={css.link}>
              <FormattedMessage id="CapeSwapAntiSwap.bundle.back" />
            </NamedLink>
          </p>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapEvidenceBundlePage;
