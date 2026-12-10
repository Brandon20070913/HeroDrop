import React, { useCallback, useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { safetyFetch } from '../../util/capeswapFeatures22';
import { approvedLinksOf } from '../../util/capeswapSafetyCore';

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
 * CapeSwap admin page, the 22 features' sections:
 *
 *   - Flagged messages: chat messages the off-site deal blocker caught on the server, and
 *     messages sent to someone who blocked the sender. One button: "Looked at it".
 *   - Reports: people and chats members reported (reported listings have their own section).
 *   - Verified link requests: the seller's link and the code that should be in that bio, with
 *     Approve and Reject.
 *   - Founding sellers: sellers the new seller limits don't apply to.
 *
 * The server checks ADMIN_USER_IDS for every request; nothing shows for anyone else.
 */

const formatDate = (intl, iso) =>
  iso
    ? intl.formatDate(new Date(iso), {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '';

const ProfileLink = ({ id, name }) => {
  const intl = useIntl();
  return id ? (
    <NamedLink className={css.listingTitle} name="ProfilePage" params={{ id }}>
      {name || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' })}
    </NamedLink>
  ) : null;
};

// The address is built again from the name, the same way a profile does it
const linkUrl = (platform, handle) =>
  approvedLinksOf({ capeswapLinks: { [platform]: { handle, status: 'approved' } } }, [platform])[0]
    ?.url || null;

const MessageRow = ({ item, busy, onDecide }) => {
  const intl = useIntl();
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          {(item.kinds || []).map(kind => (
            <li key={kind} className={css.kind}>
              <FormattedMessage id={`HeroDrop.safety.admin.messages.kind.${kind}`} />
            </li>
          ))}
          {item.toBlocker ? (
            <li className={css.kind}>
              <FormattedMessage id="HeroDrop.safety.admin.messages.kind.toBlocker" />
            </li>
          ) : null}
        </ul>
        <span className={css.date}>{formatDate(intl, item.at)}</span>
      </div>
      <blockquote className={css.quote}>{item.text}</blockquote>
      <p className={css.meta}>
        <FormattedMessage
          id="HeroDrop.safety.admin.messages.from"
          values={{ name: <ProfileLink id={item.sender} name={item.name} /> }}
        />
      </p>
      <p className={css.meta}>
        <FormattedMessage id="HeroDrop.safety.admin.orderId" values={{ id: item.tx }} />
      </p>
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide(item.id, 'done')}>
          <FormattedMessage id="HeroDrop.safety.admin.done" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

const ReportRow = ({ item, busy, onDecide }) => {
  const intl = useIntl();
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          <li className={css.kind}>
            <FormattedMessage id={`HeroDrop.safety.report.reason.${item.reason}`} />
          </li>
        </ul>
        <span className={css.date}>{formatDate(intl, item.at)}</span>
      </div>
      <p className={css.meta}>
        <FormattedMessage
          id={`HeroDrop.safety.admin.reports.about.${item.type}`}
          values={{ name: <ProfileLink id={item.about} name={item.name} /> }}
        />
      </p>
      {item.type === 'thread' ? (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.safety.admin.orderId" values={{ id: item.target }} />
        </p>
      ) : null}
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide(item.id, 'done')}>
          <FormattedMessage id="HeroDrop.safety.admin.done" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

const LinkRow = ({ item, busy, onDecide }) => {
  const intl = useIntl();
  const platform = intl.formatMessage({ id: `HeroDrop.safety.links.platform.${item.platform}` });
  const url = linkUrl(item.platform, item.handle);
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          <li className={css.kind}>{platform}</li>
        </ul>
        <span className={css.date}>{formatDate(intl, item.at)}</span>
      </div>
      <p className={css.meta}>
        <FormattedMessage
          id="HeroDrop.safety.admin.links.from"
          values={{ name: <ProfileLink id={item.user} name={item.name} /> }}
        />
      </p>
      <p className={css.linkLine}>
        {url ? (
          <a href={url} target="_blank" rel="nofollow noopener noreferrer">
            @{item.handle}
          </a>
        ) : (
          <span>@{item.handle}</span>
        )}
      </p>
      <p className={css.meta}>
        <FormattedMessage
          id={url ? 'HeroDrop.safety.admin.links.look' : 'HeroDrop.safety.admin.links.lookNoPage'}
          values={{ platform, code: <strong className={css.code}>{item.code}</strong> }}
        />
      </p>
      <Actions>
        <PillButton disabled={busy} onClick={() => onDecide(item.id, 'approve')}>
          <FormattedMessage id="HeroDrop.safety.admin.links.approve" />
        </PillButton>
        <PillButton variant="secondary" disabled={busy} onClick={() => onDecide(item.id, 'reject')}>
          <FormattedMessage id="HeroDrop.safety.admin.links.reject" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

// CapeSwap Shelf shot reviews (22 features, 22): a buyer's photos waiting for a yes or a no
const ShotRow = ({ item, busy, onDecide }) => {
  const intl = useIntl();
  const photos = item.photos || [];
  return (
    <OneTapCard as="li" className={css.item}>
      <div className={css.itemHead}>
        <ul className={css.kinds}>
          <li className={css.kind}>
            <FormattedMessage
              id="HeroDrop.shelfShots.admin.count"
              values={{ count: photos.length }}
            />
          </li>
        </ul>
        <span className={css.date}>{formatDate(intl, item.at)}</span>
      </div>
      <p className={css.meta}>
        <FormattedMessage
          id="HeroDrop.shelfShots.admin.from"
          values={{
            buyer: <ProfileLink id={item.buyer} name={item.buyerName} />,
            seller: <ProfileLink id={item.seller} name={item.sellerName} />,
            title: item.title || intl.formatMessage({ id: 'HeroDrop.shelfShots.admin.noTitle' }),
          }}
        />
      </p>
      {photos.length > 0 ? (
        <ul className={css.shotPhotos}>
          {photos.map((photo, i) => (
            <li key={photo.url} className={css.shotPhoto}>
              <a href={photo.full} target="_blank" rel="noopener noreferrer">
                <img
                  src={photo.full}
                  alt={intl.formatMessage(
                    { id: 'HeroDrop.shelfShots.admin.photoAlt' },
                    { number: i + 1, name: item.buyerName, title: item.title }
                  )}
                />
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.shelfShots.admin.gone" />
        </p>
      )}
      <Actions>
        {photos.length > 0 ? (
          <PillButton disabled={busy} onClick={() => onDecide(item.id, 'approve')}>
            <FormattedMessage id="HeroDrop.shelfShots.admin.approve" />
          </PillButton>
        ) : null}
        <PillButton variant="secondary" disabled={busy} onClick={() => onDecide(item.id, 'reject')}>
          <FormattedMessage id="HeroDrop.shelfShots.admin.reject" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

// The approved photos that are showing now, one line for each order, with "Take down"
const ShownShots = ({ shots, busy, onTakeDown }) => {
  const intl = useIntl();
  const orders = [];
  shots.forEach(shot => {
    const order = orders.find(o => o.tx === shot.tx);
    if (order) {
      order.photos.push(shot.url);
    } else {
      orders.push({ ...shot, photos: [shot.url] });
    }
  });
  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.shelfShots.admin.shown.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.shelfShots.admin.shown.intro' })}
    >
      <ul className={css.list}>
        {orders.map(order => (
          <li key={order.tx} className={css.shownShot}>
            <ul className={css.photos}>
              {order.photos.map((url, i) => (
                <li key={url} className={css.photo}>
                  <img
                    src={url}
                    alt={intl.formatMessage(
                      { id: 'HeroDrop.shelfShots.admin.photoAlt' },
                      { number: i + 1, name: order.by, title: order.title }
                    )}
                  />
                </li>
              ))}
            </ul>
            <p className={css.meta}>
              <FormattedMessage
                id="HeroDrop.shelfShots.admin.shown.line"
                values={{
                  buyer: order.by,
                  seller: <ProfileLink id={order.seller} name={order.shop} />,
                  title: order.title,
                }}
              />
            </p>
            <Actions>
              <PillButton
                variant="secondary"
                disabled={busy === `down-${order.tx}`}
                onClick={() => onTakeDown(order.tx)}
              >
                <FormattedMessage id="HeroDrop.shelfShots.admin.takeDown" />
              </PillButton>
            </Actions>
          </li>
        ))}
      </ul>
    </OneTapCard>
  );
};

const Queue = ({ title, intro, items, empty, children }) => (
  <OneTapCard title={title} intro={intro}>
    {items.length > 0 ? (
      <ul className={css.list}>{children}</ul>
    ) : (
      <p className={css.meta}>{empty}</p>
    )}
  </OneTapCard>
);

const FoundingSellers = ({ founders, limits, salesCounted, onChange, busy, error, lastName }) => {
  const intl = useIntl();
  const [value, setValue] = useState('');
  const submit = e => {
    e.preventDefault();
    if (value.trim()) {
      onChange(value.trim(), true).then(ok => {
        if (ok) {
          setValue('');
        }
      });
    }
  };
  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.safety.admin.founders.title' })}
      intro={intl.formatMessage(
        { id: 'HeroDrop.safety.admin.founders.intro' },
        {
          sales: limits?.sales,
          listings: limits?.listings,
          price: intl.formatNumber((limits?.priceCents || 0) / 100, {
            style: 'currency',
            currency: 'USD',
            maximumFractionDigits: 0,
          }),
        }
      )}
    >
      {!salesCounted ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.safety.admin.founders.salesNotCounted" />
        </StatusLine>
      ) : null}
      <form onSubmit={submit}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapFoundingSeller">
          <FormattedMessage id="HeroDrop.safety.admin.founders.fieldLabel" />
        </label>
        <input
          id="capeswapFoundingSeller"
          className={oneTap.textInput}
          value={value}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setValue(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.safety.admin.founders.placeholder' })}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || value.trim() === ''}>
            <FormattedMessage id="HeroDrop.safety.admin.founders.add" />
          </PillButton>
        </Actions>
      </form>
      {error ? (
        <StatusLine error>
          <FormattedMessage id={`HeroDrop.safety.admin.founders.error.${error}`} />
        </StatusLine>
      ) : lastName ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.safety.admin.founders.added" values={{ name: lastName }} />
        </StatusLine>
      ) : null}
      {founders.length > 0 ? (
        <ul className={css.founders}>
          {founders.map(f => (
            <li key={f.id} className={css.founder}>
              <ProfileLink id={f.id} name={f.name} />
              <PillButton
                variant="secondary"
                small
                disabled={busy}
                onClick={() => onChange(f.id, false)}
                aria-label={intl.formatMessage(
                  { id: 'HeroDrop.safety.admin.founders.removeLabel' },
                  { name: f.name }
                )}
              >
                <FormattedMessage id="HeroDrop.safety.admin.founders.remove" />
              </PillButton>
            </li>
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.safety.admin.founders.empty" />
        </p>
      )}
    </OneTapCard>
  );
};

/**
 * @component
 * @returns {JSX.Element|null} the sections, or nothing for someone who isn't an admin
 */
const SafetyQueues = () => {
  const intl = useIntl();
  const [data, setData] = useState({ loading: true });
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(false);
  const [founderState, setFounderState] = useState({});

  const load = useCallback(() => {
    safetyFetch('/api/capeswap/admin/safety').then(result => {
      setData({ loading: false, ...result });
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onDecide = (id, action) => {
    setBusy(id);
    setError(false);
    safetyFetch('/api/capeswap/admin/safety/decide', { id, action }).then(result => {
      setBusy(null);
      if (!result.ok) {
        setError(true);
      }
      load();
    });
  };

  // CapeSwap Shelf shot reviews (22 features, 22): takes an order's approved photos down
  const onTakeDown = transactionId => {
    setBusy(`down-${transactionId}`);
    setError(false);
    safetyFetch('/api/capeswap/admin/shelf-shots/take-down', { transactionId }).then(result => {
      setBusy(null);
      if (!result.ok) {
        setError(true);
      }
      load();
    });
  };

  const onFounder = (user, on) => {
    setBusy('founder');
    setFounderState({});
    return safetyFetch('/api/capeswap/admin/founding-seller', { user, on }).then(result => {
      setBusy(null);
      if (result.ok) {
        setData(prev => ({ ...prev, founders: result.founders || [] }));
        setFounderState(on ? { lastName: result.name || '' } : {});
        return true;
      }
      setFounderState({
        error: result.status === 404 ? 'notFound' : result.status === 400 ? 'badLink' : 'failed',
      });
      return false;
    });
  };

  if (data.loading || !data.ok) {
    return null;
  }
  const switches = data.switches || {};
  const messages = data.messages || [];
  const reports = data.reports || [];
  const links = data.links || [];
  const showMessages = switches.dealBlocker || switches.blockReport || messages.length > 0;
  const showReports = switches.blockReport || reports.length > 0;
  const showLinks = switches.verifiedLinks || links.length > 0;
  const shots = data.shots || [];
  const approvedShots = data.approvedShots || [];
  const showShots = switches.shelfShots || shots.length > 0;

  return (
    <>
      {data.setupNeeded ? (
        <OneTapCard tone="cream">
          <FormattedMessage
            id={`HeroDrop.safety.admin.setup.${data.setupNeeded}`}
            values={{ id: data.adminUserId }}
          />
        </OneTapCard>
      ) : null}
      {data.adminRule === 'emails' && !data.setupNeeded ? (
        <OneTapCard tone="cream">
          <FormattedMessage
            id="HeroDrop.safety.admin.setup.ids"
            values={{ id: data.adminUserId }}
          />
        </OneTapCard>
      ) : null}
      {error ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.safety.admin.failed" />
        </StatusLine>
      ) : null}
      {data.dropped > 0 ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.safety.admin.dropped" values={{ count: data.dropped }} />
        </StatusLine>
      ) : null}

      {showMessages ? (
        <Queue
          title={intl.formatMessage({ id: 'HeroDrop.safety.admin.messages.title' })}
          intro={intl.formatMessage({ id: 'HeroDrop.safety.admin.messages.intro' })}
          items={messages}
          empty={<FormattedMessage id="HeroDrop.safety.admin.messages.empty" />}
        >
          {messages.map(item => (
            <MessageRow key={item.id} item={item} busy={busy === item.id} onDecide={onDecide} />
          ))}
        </Queue>
      ) : null}

      {showReports ? (
        <Queue
          title={intl.formatMessage({ id: 'HeroDrop.safety.admin.reports.title' })}
          intro={intl.formatMessage({ id: 'HeroDrop.safety.admin.reports.intro' })}
          items={reports}
          empty={<FormattedMessage id="HeroDrop.safety.admin.reports.empty" />}
        >
          {reports.map(item => (
            <ReportRow key={item.id} item={item} busy={busy === item.id} onDecide={onDecide} />
          ))}
        </Queue>
      ) : null}

      {showLinks ? (
        <Queue
          title={intl.formatMessage({ id: 'HeroDrop.safety.admin.links.title' })}
          intro={intl.formatMessage({ id: 'HeroDrop.safety.admin.links.intro' })}
          items={links}
          empty={<FormattedMessage id="HeroDrop.safety.admin.links.empty" />}
        >
          {links.map(item => (
            <LinkRow key={item.id} item={item} busy={busy === item.id} onDecide={onDecide} />
          ))}
        </Queue>
      ) : null}

      {showShots ? (
        <Queue
          title={intl.formatMessage({ id: 'HeroDrop.shelfShots.admin.title' })}
          intro={intl.formatMessage({ id: 'HeroDrop.shelfShots.admin.intro' })}
          items={shots}
          empty={<FormattedMessage id="HeroDrop.shelfShots.admin.empty" />}
        >
          {shots.map(item => (
            <ShotRow key={item.id} item={item} busy={busy === item.id} onDecide={onDecide} />
          ))}
        </Queue>
      ) : null}
      {showShots && approvedShots.length > 0 ? (
        <ShownShots shots={approvedShots} busy={busy} onTakeDown={onTakeDown} />
      ) : null}

      {switches.sellerLimits && !data.setupNeeded ? (
        <FoundingSellers
          founders={data.founders || []}
          limits={data.limits}
          salesCounted={data.salesCounted}
          onChange={onFounder}
          busy={busy === 'founder'}
          error={founderState.error}
          lastName={founderState.lastName}
        />
      ) : null}
    </>
  );
};

export default SafetyQueues;
