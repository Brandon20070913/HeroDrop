import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22, safetyFetch } from '../../util/capeswapFeatures22';
import { blockListsOf, useMounted } from '../../util/capeswapSafety';
import { manageDisableScrolling } from '../../ducks/ui.duck';
import { fetchCurrentUser } from '../../ducks/user.duck';
import configFeatures22 from '../../config/configFeatures22';
import configHeroDrop from '../../config/configHeroDrop';
import { Modal, NamedLink } from '../../components';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapSafety.module.css';

const REASONS = configFeatures22.reportReasons;

/**
 * CapeSwap Block and report (22 features, 5): the "Report" and "Block" links on a profile, an
 * item page and an order's chat.
 *
 * Report opens a window with the five reasons; the report goes to the admin page (/admin).
 * Block opens a short "are you sure" window. A blocked person can't buy from or message the
 * member who blocked them, and each one's listings are hidden from the other. A member who is
 * signed out is asked to log in first.
 *
 * Nothing shows on the member's own profile or listing, while the feature is switched off, or
 * before the page runs in the browser (who is signed in isn't known until then).
 *
 * @component
 * @param {Object} props
 * @param {'user'|'listing'|'thread'} props.type what is reported
 * @param {string} props.targetId the ID of the person, the listing or the order
 * @param {string?} props.userId the person a block is about (the seller, the other person)
 * @param {string?} props.userName their display name
 * @param {string?} props.className
 * @param {boolean?} props.showBlockedNote on a profile: say why a blocked member's listings are gone
 * @returns {JSX.Element|null}
 */
const ReportBlock = props => {
  const { type, targetId, userId, userName, className, showBlockedNote } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  const isOn = useFeature22('blockReport');
  const mounted = useMounted();
  const currentUser = useSelector(state => state?.user?.currentUser);
  const [open, setOpen] = useState(null); // 'report' | 'block' | null
  const [reason, setReason] = useState(null);
  const [status, setStatus] = useState('form');
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState(null);

  const myId = currentUser?.id?.uuid;
  if (!isOn || !mounted || !targetId || (userId && userId === myId)) {
    return null;
  }

  const signedOut = !myId;
  const isBlocked = !!userId && blockListsOf(currentUser).blocked.includes(userId);
  const name = userName || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' });
  const email = configHeroDrop.supportEmail;
  const emailLink = (
    <a className={css.inlineLink} href={`mailto:${email}`}>
      {email}
    </a>
  );
  const onManageDisableScrolling = (componentId, disableScrolling) =>
    dispatch(manageDisableScrolling(componentId, disableScrolling));

  const openReport = () => {
    setReason(null);
    setStatus('form');
    setOpen('report');
  };
  const openBlock = () => {
    setBlockError(null);
    setOpen('block');
  };

  const sendReport = e => {
    e.preventDefault();
    if (!reason) {
      return;
    }
    setStatus('sending');
    safetyFetch('/api/capeswap/safety/report', { type, id: targetId, reason }).then(answer => {
      setStatus(answer.ok ? 'sent' : answer.status === 401 ? 'login' : 'failed');
    });
  };

  const changeBlock = on => {
    setBlockBusy(true);
    setBlockError(null);
    safetyFetch(`/api/capeswap/safety/${on ? 'block' : 'unblock'}`, { userId }).then(answer => {
      if (!answer.ok) {
        setBlockBusy(false);
        setBlockError(answer.reason === 'too-many' ? 'tooMany' : 'failed');
        return;
      }
      // The member's own lists changed on the server: read them again
      dispatch(fetchCurrentUser({ enforce: true }))
        .catch(() => {})
        .then(() => {
          setBlockBusy(false);
          setOpen(null);
        });
    });
  };

  const logInText = (
    <p className={css.text}>
      <FormattedMessage
        id="HeroDrop.safety.logIn"
        values={{
          link: (
            <NamedLink name="LoginPage" className={css.inlineLink}>
              <FormattedMessage id="HeroDrop.safety.logInLink" />
            </NamedLink>
          ),
        }}
      />
    </p>
  );

  let reportBody;
  if (signedOut || status === 'login') {
    reportBody = logInText;
  } else if (status === 'sent') {
    reportBody = (
      <p className={css.text} role="status">
        <FormattedMessage id="HeroDrop.safety.report.sent" values={{ email: emailLink }} />
      </p>
    );
  } else {
    reportBody = (
      <form className={css.form} onSubmit={sendReport}>
        <fieldset className={css.reasons}>
          <legend className={css.legend}>
            <FormattedMessage id="HeroDrop.safety.report.question" />
          </legend>
          {REASONS.map(r => (
            <label key={r} className={css.reason}>
              <input
                type="radio"
                name={`capeswapSafetyReason-${type}`}
                value={r}
                checked={reason === r}
                onChange={() => setReason(r)}
              />
              <span>
                <FormattedMessage id={`HeroDrop.safety.report.reason.${r}`} />
              </span>
            </label>
          ))}
        </fieldset>
        {status === 'failed' ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.safety.report.failed" />
          </p>
        ) : null}
        <div className={css.windowActions}>
          <PillButton type="submit" disabled={!reason || status === 'sending'}>
            <FormattedMessage id="HeroDrop.safety.report.send" />
          </PillButton>
        </div>
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.safety.report.private" values={{ email: emailLink }} />
        </p>
      </form>
    );
  }

  const blockBody = signedOut ? (
    logInText
  ) : (
    <>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.safety.block.explain" values={{ name }} />
      </p>
      {blockError ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.safety.block.${blockError}`} />
        </p>
      ) : null}
      <div className={css.windowActions}>
        <PillButton disabled={blockBusy} onClick={() => changeBlock(true)}>
          <FormattedMessage id="HeroDrop.safety.block.confirm" />
        </PillButton>
        <PillButton variant="secondary" disabled={blockBusy} onClick={() => setOpen(null)}>
          <FormattedMessage id="HeroDrop.safety.block.cancel" />
        </PillButton>
      </div>
    </>
  );

  return (
    <div className={className ? `${css.reportBlock} ${className}` : css.reportBlock}>
      {showBlockedNote && isBlocked ? (
        <p className={`${css.blockedNote} ${css.blockedNoteRow}`} role="status">
          <FormattedMessage id="HeroDrop.safety.blocked.listingByYou" />
        </p>
      ) : null}
      <button type="button" className={css.quietLink} onClick={openReport}>
        <FormattedMessage id={`HeroDrop.safety.report.link.${type}`} />
      </button>
      {userId ? (
        isBlocked ? (
          <button
            type="button"
            className={css.quietLink}
            disabled={blockBusy}
            onClick={() => changeBlock(false)}
          >
            <FormattedMessage id="HeroDrop.safety.block.unblock" values={{ name }} />
          </button>
        ) : (
          <button type="button" className={css.quietLink} onClick={openBlock}>
            <FormattedMessage id="HeroDrop.safety.block.link" values={{ name }} />
          </button>
        )
      ) : null}
      {blockError && open !== 'block' ? (
        <p className={css.error} role="alert">
          <FormattedMessage id={`HeroDrop.safety.block.${blockError}`} />
        </p>
      ) : null}
      <Modal
        id={`CapeSwapSafetyWindow-${type}`}
        isOpen={open !== null}
        onClose={() => setOpen(null)}
        onManageDisableScrolling={onManageDisableScrolling}
        usePortal
      >
        {open === 'report' ? (
          <div className={css.window}>
            <h2 className={css.windowTitle}>
              <FormattedMessage id={`HeroDrop.safety.report.title.${type}`} />
            </h2>
            {reportBody}
          </div>
        ) : null}
        {open === 'block' ? (
          <div className={css.window}>
            <h2 className={css.windowTitle}>
              <FormattedMessage id="HeroDrop.safety.block.title" values={{ name }} />
            </h2>
            {blockBody}
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default ReportBlock;
