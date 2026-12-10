import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22, safetyFetch } from '../../util/capeswapFeatures22';
import { useBlockLists } from '../../util/capeswapSafety';
import { fetchCurrentUser } from '../../ducks/user.duck';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapSafety.module.css';

const STATUS_CLASS = { approved: css.statusApproved, rejected: css.statusRejected };

const PlatformRow = ({ platform, link, ready, busy, error, onRequest, onRemove }) => {
  const intl = useIntl();
  const [value, setValue] = useState('');
  const inputId = `capeswapLink-${platform}`;
  const name = intl.formatMessage({ id: `HeroDrop.safety.links.platform.${platform}` });
  const status = link?.status;
  return (
    <li className={css.platform}>
      <div className={css.platformHead}>
        <h3 className={css.platformName}>{name}</h3>
        {status ? (
          <span className={`${css.statusPill} ${STATUS_CLASS[status] || ''}`}>
            <FormattedMessage id={`HeroDrop.safety.links.status.${status}`} />
          </span>
        ) : null}
      </div>
      {link ? (
        <>
          <p className={css.text}>@{link.handle}</p>
          {status === 'pending' ? (
            <div className={css.codeBox}>
              <span className={css.code}>{link.code}</span>
              <p className={css.note}>
                <FormattedMessage
                  id="HeroDrop.safety.links.codeSteps"
                  values={{ platform: name }}
                />
              </p>
            </div>
          ) : null}
          {status === 'approved' ? (
            <p className={css.note}>
              <FormattedMessage id="HeroDrop.safety.links.approvedNote" />
            </p>
          ) : null}
          {status === 'rejected' ? (
            <p className={css.note}>
              <FormattedMessage
                id="HeroDrop.safety.links.rejectedNote"
                values={{ code: link.code }}
              />
            </p>
          ) : null}
        </>
      ) : null}
      {!link || status === 'rejected' ? (
        <form
          className={css.linkRow}
          onSubmit={e => {
            e.preventDefault();
            onRequest(platform, value);
          }}
        >
          <div className={css.linkField}>
            <label className={css.fieldLabel} htmlFor={inputId}>
              <FormattedMessage id="HeroDrop.safety.links.fieldLabel" values={{ platform: name }} />
            </label>
            <input
              id={inputId}
              className={css.textInput}
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={200}
              value={value}
              onChange={e => setValue(e.target.value)}
              placeholder={intl.formatMessage({
                id: `HeroDrop.safety.links.placeholder.${platform}`,
              })}
            />
          </div>
          <PillButton type="submit" disabled={busy || !ready || value.trim() === ''}>
            <FormattedMessage
              id={
                status === 'rejected'
                  ? 'HeroDrop.safety.links.tryAgain'
                  : 'HeroDrop.safety.links.getCode'
              }
            />
          </PillButton>
        </form>
      ) : null}
      {error ? (
        <p className={css.error} role="alert">
          <FormattedMessage
            id={`HeroDrop.safety.links.error.${error}`}
            values={{ platform: name }}
          />
        </p>
      ) : null}
      {link ? (
        <button
          type="button"
          className={css.quietLink}
          disabled={busy}
          onClick={() => onRemove(platform)}
          aria-label={intl.formatMessage(
            { id: 'HeroDrop.safety.links.removeLabel' },
            { platform: name }
          )}
        >
          <FormattedMessage id="HeroDrop.safety.links.remove" />
        </button>
      ) : null}
    </li>
  );
};

/**
 * CapeSwap Verified collector links (22 features, 2), in the profile settings: a seller adds
 * an Instagram, Reddit, Discord or Whatnot link, gets a short code to put in that bio, and
 * waits for the CapeSwap team to look. Nothing shows while the feature is off.
 *
 * @component
 * @returns {JSX.Element|null}
 */
export const VerifiedLinksSettings = () => {
  const isOn = useFeature22('verifiedLinks');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    let active = true;
    safetyFetch('/api/capeswap/safety/links').then(answer => {
      if (active && answer.ok) {
        setData(answer);
      }
    });
    return () => {
      active = false;
    };
  }, [isOn]);

  if (!isOn || !data) {
    return null;
  }

  const change = (path, platform, body) => {
    setBusy(platform);
    setErrors(prev => ({ ...prev, [platform]: null }));
    safetyFetch(path, body).then(answer => {
      setBusy(null);
      if (answer.ok) {
        setData(prev => ({ ...prev, links: answer.links }));
      } else {
        const error =
          answer.reason === 'bad-link'
            ? 'badLink'
            : answer.error === 'setup-needed'
            ? 'notReady'
            : answer.status === 429
            ? 'tooOften'
            : 'failed';
        setErrors(prev => ({ ...prev, [platform]: error }));
      }
    });
  };

  return (
    <section className={css.settings}>
      <h2 className={css.settingsTitle}>
        <FormattedMessage id="HeroDrop.safety.links.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.safety.links.intro" />
      </p>
      {!data.ready ? (
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.safety.links.error.notReady" />
        </p>
      ) : null}
      <ul className={css.platforms}>
        {(data.platforms || []).map(platform => (
          <PlatformRow
            key={platform}
            platform={platform}
            link={data.links?.[platform] || null}
            ready={data.ready}
            busy={busy === platform}
            error={errors[platform]}
            onRequest={(p, link) =>
              change('/api/capeswap/safety/links/request', p, { platform: p, link })
            }
            onRemove={p => change('/api/capeswap/safety/links/remove', p, { platform: p })}
          />
        ))}
      </ul>
    </section>
  );
};

/**
 * CapeSwap Block (22 features, 5), in the profile settings: the people this member blocked,
 * each with an Unblock button. Nothing shows while the list is empty.
 *
 * @component
 * @returns {JSX.Element|null}
 */
export const BlockedPeople = () => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const { blocked, names } = useBlockLists();
  const [busy, setBusy] = useState(null);
  const [failed, setFailed] = useState(false);
  if (blocked.length === 0) {
    return null;
  }
  const unblock = userId => {
    setBusy(userId);
    setFailed(false);
    safetyFetch('/api/capeswap/safety/unblock', { userId }).then(answer => {
      if (!answer.ok) {
        setBusy(null);
        setFailed(true);
        return;
      }
      dispatch(fetchCurrentUser({ enforce: true }))
        .catch(() => {})
        .then(() => setBusy(null));
    });
  };
  return (
    <section className={css.settings}>
      <h2 className={css.settingsTitle}>
        <FormattedMessage id="HeroDrop.safety.blocked.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.safety.blocked.intro" />
      </p>
      {failed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.safety.block.failed" />
        </p>
      ) : null}
      <ul className={css.blockedList}>
        {blocked.map(userId => {
          const name = names[userId] || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' });
          return (
            <li key={userId} className={css.blockedPerson}>
              <span>{name}</span>
              <PillButton
                variant="secondary"
                small
                disabled={busy === userId}
                onClick={() => unblock(userId)}
                aria-label={intl.formatMessage({ id: 'HeroDrop.safety.block.unblock' }, { name })}
              >
                <FormattedMessage id="HeroDrop.safety.blocked.unblock" />
              </PillButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
};
