import React, { useCallback, useEffect, useState } from 'react';

import configProtection from '../../config/configProtectionSuite';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { dateOf, useProtection } from '../../util/capeswapProtection';

import { NamedLink } from '../../components';
import {
  Actions,
  ChoicePills,
  OneTapCard,
  PillButton,
  StatusLine,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap protection suite 4.1: "Banned accounts" on the admin page, while PROTECT_BAN_GRAPH is
 * on. Three parts: ban an account, the accounts that match a banned one (they were stopped, and
 * an admin can let them through), and the banned accounts. The server checks ADMIN_USER_IDS for
 * every request.
 */
const URL = '/api/capeswap/admin/protection';
const KINDS = ['account', 'address', 'phone', 'email', 'card', 'bank'];
const REASONS = configProtection.bans.reasons;
const T = 'CapeSwapProtection.bans';

const kindsText = (intl, kinds) =>
  intl.formatList(
    KINDS.filter(k => kinds.includes(k)).map(k => intl.formatMessage({ id: `${T}.kind.${k}` })),
    { type: 'conjunction' }
  );

const AccountLink = ({ id, name }) => (
  <NamedLink className={css.listingTitle} name="ProfilePage" params={{ id }}>
    {name || id}
  </NamedLink>
);

/** Two clicks: the first asks, the second bans. */
const BanForm = ({ onDone }) => {
  const intl = useIntl();
  const [account, setAccount] = useState('');
  const [reason, setReason] = useState(null);
  const [note, setNote] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState(null); // { problem } or { done: { listings, radar } }

  const change = set => value => {
    set(value);
    setAsking(false);
    setAnswer(null);
  };
  const submit = e => {
    e.preventDefault();
    if (!account.trim() || !reason) {
      setAnswer({ problem: 'missing' });
      return;
    }
    if (!asking) {
      setAnswer(null);
      setAsking(true);
      return;
    }
    setBusy(true);
    firstsFetch(`${URL}/ban`, { account: account.trim(), reason, note }).then(got => {
      setBusy(false);
      setAsking(false);
      if (got.ok) {
        setAccount('');
        setReason(null);
        setNote('');
        setAnswer({ done: got });
        onDone();
        return;
      }
      setAnswer({
        problem:
          got.reason === 'own-account'
            ? 'ownAccount'
            : ['not-found', 'bad-request'].includes(got.error)
            ? 'notFound'
            : 'failed',
      });
    });
  };
  return (
    <form onSubmit={submit}>
      <label className={css.blockLabel} htmlFor="capeswap-ban-account">
        <FormattedMessage id={`${T}.accountLabel`} />
      </label>
      <input
        id="capeswap-ban-account"
        type="text"
        autoComplete="off"
        value={account}
        onChange={e => change(setAccount)(e.target.value)}
      />
      <ChoicePills
        legend={intl.formatMessage({ id: `${T}.reasonLabel` })}
        name="capeswap-ban-reason"
        options={REASONS.map(value => ({
          value,
          label: intl.formatMessage({ id: `${T}.reason.${value}` }),
        }))}
        value={reason}
        onChange={change(setReason)}
      />
      <label className={css.blockLabel} htmlFor="capeswap-ban-note">
        <FormattedMessage id={`${T}.noteLabel`} />
      </label>
      <input
        id="capeswap-ban-note"
        type="text"
        autoComplete="off"
        maxLength={500}
        value={note}
        onChange={e => change(setNote)(e.target.value)}
      />
      {asking ? (
        <StatusLine>
          <FormattedMessage id={`${T}.askFirst`} />
        </StatusLine>
      ) : null}
      <Actions>
        <PillButton type="submit" small disabled={busy}>
          <FormattedMessage id={asking ? `${T}.confirm` : `${T}.ban`} />
        </PillButton>
        {asking ? (
          <PillButton variant="secondary" small disabled={busy} onClick={() => setAsking(false)}>
            <FormattedMessage id={`${T}.cancel`} />
          </PillButton>
        ) : null}
      </Actions>
      {answer?.problem ? (
        <StatusLine error>
          <FormattedMessage id={`${T}.problem.${answer.problem}`} />
        </StatusLine>
      ) : null}
      {answer?.done ? (
        <StatusLine>
          <FormattedMessage id={`${T}.done`} values={{ listings: answer.done.listings || 0 }} />{' '}
          <FormattedMessage id={answer.done.radar?.done ? `${T}.radarDone` : `${T}.radarNotDone`} />
        </StatusLine>
      ) : null}
    </form>
  );
};

const Row = ({ children, action, busy, onAction, failed }) => (
  <li className={css.founder}>
    <span>{children}</span>
    <span>
      <PillButton variant="secondary" small disabled={busy} onClick={onAction}>
        <FormattedMessage id={`${T}.${action}`} />
      </PillButton>
      {failed ? (
        <StatusLine error>
          <FormattedMessage id={`${T}.problem.failed`} />
        </StatusLine>
      ) : null}
    </span>
  </li>
);

const BansCard = () => {
  const intl = useIntl();
  const { on } = useProtection();
  const isOn = !!on.banGraph;
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [failed, setFailed] = useState(null);
  const text = id => intl.formatMessage({ id: `${T}.${id}` });

  const load = useCallback(() => firstsFetch(`${URL}/bans`).then(setData), []);
  useEffect(() => {
    if (isOn) {
      load();
    }
  }, [isOn, load]);

  // Nothing at all until the server says this person is on the team
  if (!isOn || !data || data.status === 401 || data.status === 403) {
    return null;
  }

  const run = (key, path, body) => {
    setBusy(key);
    setFailed(null);
    firstsFetch(`${URL}/${path}`, body).then(got => {
      setBusy(null);
      if (got.ok) {
        load();
      } else {
        setFailed(key);
      }
    });
  };
  const rowState = key => ({ busy: busy === key, failed: failed === key });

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
          <BanForm onDone={load} />
          <section aria-label={text('matches')}>
            <h3 className={css.listingTitle}>{text('matches')}</h3>
            {data.matches.length > 0 ? (
              <ul className={css.founders}>
                {data.matches.map(m => (
                  <Row
                    key={m.userId}
                    action={m.cleared ? 'stopAgain' : 'letThrough'}
                    onAction={() =>
                      run(`match-${m.userId}`, 'let-through', {
                        userId: m.userId,
                        clear: !m.cleared,
                      })
                    }
                    {...rowState(`match-${m.userId}`)}
                  >
                    <AccountLink id={m.userId} name={m.name} /> · {dateOf(intl, m.at)} ·{' '}
                    <FormattedMessage id={`${T}.stage.${m.stage}`} values={{ count: m.times }} /> ·{' '}
                    <FormattedMessage
                      id={`${T}.sameThings`}
                      values={{ things: kindsText(intl, m.kinds) }}
                    />
                    {m.cleared ? (
                      <>
                        {' '}
                        · <FormattedMessage id={`${T}.cleared`} />
                      </>
                    ) : null}
                  </Row>
                ))}
              </ul>
            ) : (
              <p className={css.meta}>{text('noMatches')}</p>
            )}
          </section>
          <section aria-label={text('list')}>
            <h3 className={css.listingTitle}>{text('list')}</h3>
            {data.bans.length > 0 ? (
              <ul className={css.founders}>
                {data.bans.map(b => (
                  <Row
                    key={b.userId}
                    action="lift"
                    onAction={() => run(`ban-${b.userId}`, 'unban', { userId: b.userId })}
                    {...rowState(`ban-${b.userId}`)}
                  >
                    <AccountLink id={b.userId} name={b.name} /> · {dateOf(intl, b.at)} ·{' '}
                    <FormattedMessage id={`${T}.reason.${b.reason}`} />
                    {b.note ? ` · ${b.note}` : null} ·{' '}
                    <FormattedMessage id={b.radar.done ? `${T}.radarDone` : `${T}.radarNotDone`} />
                  </Row>
                ))}
              </ul>
            ) : (
              <p className={css.meta}>{text('noBans')}</p>
            )}
          </section>
          {!data.canPush ? <p className={css.help}>{text('noRadarKey')}</p> : null}
          <p className={css.help}>{text('console')}</p>
        </>
      )}
    </OneTapCard>
  );
};

export default BansCard;
