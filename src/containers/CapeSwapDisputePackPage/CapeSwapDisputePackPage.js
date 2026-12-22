import React, { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { apiBaseUrl } from '../../util/api';
import { firstsFetch } from '../../util/capeswapFirsts';
import { dateOf, dollarsOf } from '../../util/capeswapProtection';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import {
  Actions,
  OneTapCard,
  PillButton,
  StatusLine,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';
import { Warning } from '../../components/CapeSwapProtection/OrderProtectionParts';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapDisputePackPage.module.css';

const BASE = '/api/capeswap/admin/protection';
const KNOWN_TIMERS = ['refund', 'payout', 'review'];

const fileHref = (id, name) =>
  `${apiBaseUrl()}${BASE}/dispute-file?transactionId=${encodeURIComponent(id)}&name=${name}`;

const Section = ({ titleId, children }) => (
  <OneTapCard as="section" className={css.section}>
    <h2 className={css.sectionTitle}>
      <FormattedMessage id={titleId} />
    </h2>
    {children}
  </OneTapCard>
);

/**
 * CapeSwap protection suite, Phase 2.3: the evidence pack for one bank dispute
 * (/admin/disputes/:id). Everything Stripe's form asks for, made from the order's own record:
 * read it, download the files, then put it on the dispute as a draft or send it to the bank.
 * Sending is final, so it asks once more. Admins only: the server checks ADMIN_USER_IDS.
 *
 * @component
 * @returns {JSX.Element}
 */
const CapeSwapDisputePackPage = () => {
  const intl = useIntl();
  const { id } = useParams();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(null);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState(null);

  const load = useCallback(() => {
    setData({ loading: true });
    return firstsFetch(`${BASE}/dispute?transactionId=${encodeURIComponent(id)}`).then(got =>
      setData({ loading: false, ...got })
    );
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  const send = submit => {
    setBusy(submit ? 'submit' : 'draft');
    setAnswer(null);
    setAsking(false);
    return firstsFetch(`${BASE}/dispute-send`, { transactionId: id, submit }).then(got => {
      setBusy(null);
      if (got.ok) {
        setAnswer(submit ? 'submitted' : 'drafted');
        load();
      } else {
        setAnswer(got.reason === 'not-open' ? 'not-open' : 'failed');
      }
    });
  };

  let body;
  if (data.loading) {
    body = <StatusLine>{intl.formatMessage({ id: 'HeroDrop.review.loading' })}</StatusLine>;
  } else if (!data.ok) {
    body = (
      <OneTapCard tone="tile">
        <p className={css.line}>
          <FormattedMessage
            id={
              data.status === 401 || data.status === 403
                ? 'HeroDrop.review.notAllowed'
                : data.status === 404
                ? 'CapeSwapProtection.pack.notFound'
                : 'CapeSwapProtection.admin.failed'
            }
          />
        </p>
      </OneTapCard>
    );
  } else {
    const { dispute, record, texts, files = [], leftOut, canSend } = data;
    const timer = dispute?.nextTimer;
    const canAnswer = dispute?.stage === 'answer' && !dispute.sent?.submitted;
    body = (
      <>
        <Section titleId="CapeSwapProtection.pack.dispute">
          {!dispute ? (
            <p className={css.line}>
              <FormattedMessage id="CapeSwapProtection.pack.noDispute" />
            </p>
          ) : (
            <>
              <p className={css.line}>
                <strong>{dollarsOf(intl, dispute.amount, dispute.currency)}</strong> ·{' '}
                <FormattedMessage id={`CapeSwapProtection.admin.stage.${dispute.stage}`} />
              </p>
              <p className={css.line}>
                <FormattedMessage
                  id="CapeSwapProtection.pack.reason"
                  values={{ reason: `${dispute.reason || 'unknown'}`.replace(/_/g, ' ') }}
                />
              </p>
              {canAnswer && dispute.dueBy ? (
                <p className={css.line}>
                  <strong>
                    <FormattedMessage
                      id="CapeSwapProtection.admin.dueBy"
                      values={{ date: dateOf(intl, dispute.dueBy) }}
                    />
                  </strong>
                </p>
              ) : null}
              {dispute.payoutHeld ? (
                <p className={css.line}>
                  <FormattedMessage id="CapeSwapProtection.pack.payoutHeld" />
                </p>
              ) : null}
              {dispute.frozen && KNOWN_TIMERS.includes(timer?.does) ? (
                <Warning titleId="CapeSwapProtection.pack.timerTitle">
                  <FormattedMessage
                    id={`CapeSwapProtection.pack.timer.${timer.does}`}
                    values={{ date: dateOf(intl, timer.at) }}
                  />
                </Warning>
              ) : null}
            </>
          )}
        </Section>

        <Section titleId="CapeSwapProtection.pack.files">
          <p className={css.line}>
            <FormattedMessage
              id={
                record?.source !== 'record'
                  ? 'CapeSwapProtection.pack.noRecord'
                  : record.intact
                  ? 'CapeSwapProtection.pack.recordIntact'
                  : 'CapeSwapProtection.pack.recordBroken'
              }
              values={{ count: record?.entries || 0 }}
            />
          </p>
          <ul className={css.files}>
            {files.map(f => (
              <li key={f.name}>
                <a className={css.link} href={fileHref(id, f.name)}>
                  {f.title} (PDF)
                </a>{' '}
                <span className={css.small}>
                  <FormattedMessage
                    id="CapeSwapProtection.pack.fileSize"
                    values={{ pages: f.pages, kb: Math.max(1, Math.round(f.bytes / 1024)) }}
                  />
                </span>
              </li>
            ))}
            {record?.source === 'record' ? (
              <li>
                <a className={css.link} href={fileHref(id, 'record')}>
                  <FormattedMessage id="CapeSwapProtection.pack.recordFile" />
                </a>
              </li>
            ) : null}
          </ul>
          {leftOut > 0 ? (
            <p className={css.line}>
              <FormattedMessage id="CapeSwapProtection.pack.leftOut" values={{ count: leftOut }} />
            </p>
          ) : null}
          <p className={css.small}>
            <FormattedMessage id="CapeSwapProtection.pack.signature" />
          </p>
        </Section>

        <Section titleId="CapeSwapProtection.pack.texts">
          <dl className={css.texts}>
            {Object.keys(texts || {}).map(name => (
              <React.Fragment key={name}>
                <dt>{name.replace(/_/g, ' ')}</dt>
                <dd>{texts[name]}</dd>
              </React.Fragment>
            ))}
          </dl>
        </Section>

        {dispute ? (
          <Section titleId="CapeSwapProtection.pack.send">
            {dispute.sent ? (
              <p className={css.line}>
                <FormattedMessage
                  id={
                    dispute.sent.submitted
                      ? 'CapeSwapProtection.pack.sentOn'
                      : 'CapeSwapProtection.pack.draftedOn'
                  }
                  values={{ date: dateOf(intl, dispute.sent.at) }}
                />
              </p>
            ) : null}
            {canAnswer && canSend ? (
              <>
                <p className={css.line}>
                  <FormattedMessage id="CapeSwapProtection.pack.sendHelp" />
                </p>
                <Actions>
                  <PillButton variant="secondary" disabled={!!busy} onClick={() => send(false)}>
                    <FormattedMessage id="CapeSwapProtection.pack.draft" />
                  </PillButton>
                  <PillButton disabled={!!busy} onClick={() => setAsking(true)}>
                    <FormattedMessage id="CapeSwapProtection.pack.submit" />
                  </PillButton>
                </Actions>
                {asking ? (
                  <Warning titleId="CapeSwapProtection.pack.sureTitle">
                    <FormattedMessage id="CapeSwapProtection.pack.sureBody" />
                    <Actions>
                      <PillButton disabled={!!busy} onClick={() => send(true)}>
                        <FormattedMessage id="CapeSwapProtection.pack.sureYes" />
                      </PillButton>
                      <PillButton variant="quiet" onClick={() => setAsking(false)}>
                        <FormattedMessage id="CapeSwapProtection.pack.sureNo" />
                      </PillButton>
                    </Actions>
                  </Warning>
                ) : null}
              </>
            ) : canAnswer ? (
              <p className={css.line}>
                <FormattedMessage id="CapeSwapProtection.pack.noKey" />
              </p>
            ) : (
              <p className={css.line}>
                <FormattedMessage id="CapeSwapProtection.pack.nothingToSend" />
              </p>
            )}
            {busy ? (
              <StatusLine>
                <FormattedMessage id="CapeSwapProtection.pack.sending" />
              </StatusLine>
            ) : answer ? (
              <StatusLine error={['failed', 'not-open'].includes(answer)}>
                <FormattedMessage id={`CapeSwapProtection.pack.answer.${answer}`} />
              </StatusLine>
            ) : null}
          </Section>
        ) : null}
      </>
    );
  }

  const title = intl.formatMessage({ id: 'CapeSwapProtection.pack.title' });
  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>{title}</h1>
            <p className={css.intro}>
              {data.title ? <strong>{data.title}</strong> : null}{' '}
              <NamedLink className={css.link} name="CapeSwapAdminPage">
                <FormattedMessage id="CapeSwapProtection.pack.back" />
              </NamedLink>
            </p>
          </header>
          {body}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapDisputePackPage;
