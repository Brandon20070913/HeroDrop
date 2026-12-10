import React, { useCallback, useEffect, useState } from 'react';

import configFeatures22 from '../../config/configFeatures22';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { safetyFetch } from '../../util/capeswapFeatures22';

import { NamedLink } from '../../components';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap admin page, the growth sections (22 features, Batch 3):
 *
 *   - Seller invites (29): how many sellers joined through an invite link, and how many
 *     rewards were given.
 *   - Creator codes (28): make a code and attach it to a creator's account, see each code's
 *     numbers, take a code away.
 *
 * Each section shows only while its feature is switched on. The server checks ADMIN_USER_IDS
 * for every request; nothing shows for anyone else.
 */

const usd = (intl, cents) =>
  intl.formatNumber((cents || 0) / 100, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  });

// "5" or "7.50" in dollars as whole cents, or NaN
const centsOf = text => {
  const clean = `${text}`.trim().replace(/^\$/, '');
  return /^\d{1,4}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : NaN;
};

const KNOWN_ERRORS = ['text', 'reserved', 'creator', 'credit', 'taken', 'max'];

const CreatorCodes = ({ codes, settings, onCreate, onRemove, busy, state }) => {
  const intl = useIntl();
  const [code, setCode] = useState('');
  const [creator, setCreator] = useState('');
  const [credit, setCredit] = useState(`${(settings.creditCents || 0) / 100}`);
  const submit = e => {
    e.preventDefault();
    onCreate({ code: code.trim(), creator: creator.trim(), creditCents: centsOf(credit) }).then(
      ok => {
        if (ok) {
          setCode('');
          setCreator('');
        }
      }
    );
  };
  const money = { off: usd(intl, settings.offCents), minOrder: usd(intl, settings.minOrderCents) };
  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.creator.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.creator.admin.intro' }, money)}
    >
      <form onSubmit={submit}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapCreatorCode">
          <FormattedMessage id="HeroDrop.creator.admin.codeLabel" />
        </label>
        <input
          id="capeswapCreatorCode"
          className={oneTap.textInput}
          value={code}
          maxLength={30}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setCode(e.target.value.toUpperCase())}
        />
        <label className={oneTap.fieldLabel} htmlFor="capeswapCreatorUser">
          <FormattedMessage id="HeroDrop.creator.admin.creatorLabel" />
        </label>
        <input
          id="capeswapCreatorUser"
          className={oneTap.textInput}
          value={creator}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setCreator(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.safety.admin.founders.placeholder' })}
        />
        <label className={oneTap.fieldLabel} htmlFor="capeswapCreatorCredit">
          <FormattedMessage id="HeroDrop.creator.admin.creditLabel" />
        </label>
        <input
          id="capeswapCreatorCredit"
          className={oneTap.textInput}
          value={credit}
          inputMode="decimal"
          maxLength={8}
          onChange={e => setCredit(e.target.value)}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || code.trim() === '' || creator.trim() === ''}>
            <FormattedMessage id="HeroDrop.creator.admin.add" />
          </PillButton>
        </Actions>
      </form>
      {state.error ? (
        <StatusLine error>
          <FormattedMessage
            id={`HeroDrop.creator.admin.error.${state.error}`}
            values={{
              max: usd(intl, settings.maxCreditCents),
              maxCodes: settings.maxCodes,
              minLength: configFeatures22.shopCodeMinLength,
              maxLength: configFeatures22.shopCodeMaxLength,
            }}
          />
        </StatusLine>
      ) : state.added ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.creator.admin.added" values={state.added} />
        </StatusLine>
      ) : null}
      {codes.length > 0 ? (
        <ul className={css.founders}>
          {codes.map(c => (
            <li key={c.code} className={css.founder}>
              <span>
                <strong className={css.code}>{c.code}</strong>{' '}
                <NamedLink
                  className={css.listingTitle}
                  name="ProfilePage"
                  params={{ id: c.creatorId }}
                >
                  {c.name || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' })}
                </NamedLink>
                <span className={css.meta}>
                  {' '}
                  <FormattedMessage
                    id="HeroDrop.creator.admin.row"
                    values={{
                      credit: usd(intl, c.creditCents),
                      uses: c.uses,
                      pending: c.pending,
                      earned: usd(intl, c.earnedCents),
                    }}
                  />
                </span>
              </span>
              <PillButton
                variant="secondary"
                small
                disabled={busy}
                onClick={() => onRemove(c.code)}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.shopCode.removeLabel' },
                  { code: c.code }
                )}
              >
                <FormattedMessage id="HeroDrop.shopCode.remove" />
              </PillButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.creator.admin.empty" />
        </p>
      )}
    </OneTapCard>
  );
};

/**
 * @component
 * @returns {JSX.Element|null} the sections, or nothing for someone who isn't an admin
 */
const GrowthQueues = () => {
  const intl = useIntl();
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState({});

  const load = useCallback(() => {
    safetyFetch('/api/capeswap/admin/growth').then(result => {
      setData({ loading: false, ...result });
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const change = (path, body, added) => {
    setBusy(true);
    setState({});
    return safetyFetch(path, body).then(result => {
      setBusy(false);
      if (result.ok) {
        setData(prev => ({ ...prev, creatorCodes: result.creatorCodes || [] }));
        setState(added ? { added: { code: result.code, name: result.name } } : {});
        return true;
      }
      setState({ error: KNOWN_ERRORS.includes(result.reason) ? result.reason : 'failed' });
      return false;
    });
  };

  if (data.loading || !data.ok || (!data.invitesOn && !data.creatorCodesOn)) {
    return null;
  }
  const settings = data.settings || {};
  return (
    <>
      {data.setupNeeded ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.creator.admin.setupNeeded" />
        </StatusLine>
      ) : null}
      {data.invitesOn ? (
        <OneTapCard
          title={intl.formatMessage({ id: 'HeroDrop.invite.admin.title' })}
          intro={intl.formatMessage(
            { id: 'HeroDrop.invite.admin.intro' },
            { sales: settings.inviteSales }
          )}
        >
          <p className={css.meta}>
            <FormattedMessage
              id="HeroDrop.invite.admin.numbers"
              values={{
                claimed: data.invites?.claimed || 0,
                rewarded: data.invites?.rewarded || 0,
              }}
            />
          </p>
        </OneTapCard>
      ) : null}
      {data.creatorCodesOn ? (
        <CreatorCodes
          codes={data.creatorCodes || []}
          settings={settings}
          busy={busy}
          state={state}
          onCreate={body => {
            if (!Number.isInteger(body.creditCents)) {
              setState({ error: 'credit' });
              return Promise.resolve(false);
            }
            return change('/api/capeswap/admin/creator-codes', body, true);
          }}
          onRemove={code => change('/api/capeswap/admin/creator-codes/remove', { code }, false)}
        />
      ) : null}
    </>
  );
};

export default GrowthQueues;
