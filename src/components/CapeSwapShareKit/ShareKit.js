import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { copyText } from '../../util/capeswapShare';
import { canShareFile, makeShareImage } from '../../util/capeswapShareKit';
import { Modal } from '../../components';
import { WORDMARK } from '../Logo/Logo';

import css from './CapeSwapShareKit.module.css';

const COPIED_MS = 2500;

const ShareIcon = () => (
  <svg
    className={css.icon}
    width="20"
    height="20"
    viewBox="0 0 20 20"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5M4 11v4.5A1.5 1.5 0 0 0 5.5 17h9a1.5 1.5 0 0 0 1.5-1.5V11"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

/**
 * CapeSwap Share kit (22 features, 18): a Share button on a listing. It opens a window with a
 * 1080 x 1920 picture of the listing (main photo, title, price, the CapeSwap logo and
 * capeswap.com), made in the browser, and three things to do with it: Download image, Share
 * (the phone's own share sheet, where the browser has one for pictures) and Copy link.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {string} props.title the listing's title
 * @param {string?} props.price the price as the page shows it
 * @param {string?} props.photoUrl the main photo
 * @param {string} props.url the listing's address
 * @param {Function} props.onManageDisableScrolling
 * @param {Function?} props.makeImage for tests
 * @returns {JSX.Element|null}
 */
const ShareKit = props => {
  const {
    className,
    title,
    price,
    photoUrl,
    url,
    onManageDisableScrolling,
    makeImage = makeShareImage,
  } = props;
  const intl = useIntl();
  const isOn = useFeature22('shareKit');
  const [open, setOpen] = useState(false);
  const [state, setState] = useState({ status: 'idle' }); // idle | making | ready | failed
  const [copied, setCopied] = useState(false);
  const madeFor = useRef(null);
  const objectUrl = useRef(null);

  const forget = () => {
    if (objectUrl.current) {
      window.URL.revokeObjectURL(objectUrl.current);
      objectUrl.current = null;
    }
  };
  useEffect(() => forget, []);
  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  if (!isOn) {
    return null;
  }

  const site = intl.formatMessage({ id: 'HeroDrop.shareKit.site' });
  const key = [photoUrl, title, price].join('|');
  const start = () => {
    setOpen(true);
    if (madeFor.current === key && state.status === 'ready') {
      return;
    }
    madeFor.current = key;
    setState({ status: 'making' });
    makeImage({ photoUrl, title, price: price || '', site, wordmark: WORDMARK })
      .then(image => {
        if (madeFor.current !== key) {
          return;
        }
        forget();
        objectUrl.current = window.URL.createObjectURL(image.blob);
        setState({
          status: 'ready',
          src: objectUrl.current,
          file: image.file,
          fileName: image.fileName,
          canShare: canShareFile(image.file),
        });
      })
      .catch(() => {
        if (madeFor.current === key) {
          madeFor.current = null;
          setState({ status: 'failed' });
        }
      });
  };
  const share = () => {
    const text = intl.formatMessage({ id: 'HeroDrop.shareKit.shareText' }, { title, price });
    window.navigator
      .share({ files: [state.file], title, text, url })
      // Closing the share sheet is not an error
      .catch(() => undefined);
  };
  const copy = () => copyText(url).then(ok => setCopied(!!ok));

  return (
    <>
      <button
        type="button"
        className={classNames(css.button, className)}
        onClick={start}
        aria-label={intl.formatMessage({ id: 'HeroDrop.shareKit.buttonLabel' })}
        aria-haspopup="dialog"
      >
        <ShareIcon />
      </button>
      <Modal
        id="CapeSwapShareKit"
        isOpen={open}
        onClose={() => setOpen(false)}
        onManageDisableScrolling={onManageDisableScrolling}
        usePortal
      >
        <div className={css.window}>
          <h2 className={css.title}>
            <FormattedMessage id="HeroDrop.shareKit.title" />
          </h2>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.shareKit.intro" />
          </p>
          <div className={css.preview} aria-busy={state.status === 'making'}>
            {state.status === 'ready' ? (
              <img
                className={css.image}
                src={state.src}
                width="1080"
                height="1920"
                alt={intl.formatMessage({ id: 'HeroDrop.shareKit.imageAlt' }, { title, price })}
              />
            ) : (
              <p className={css.status} role="status">
                <FormattedMessage
                  id={
                    state.status === 'failed'
                      ? 'HeroDrop.shareKit.failed'
                      : 'HeroDrop.shareKit.making'
                  }
                />
              </p>
            )}
          </div>
          <div className={css.actions}>
            {state.status === 'ready' ? (
              <a className={css.primary} href={state.src} download={state.fileName}>
                <FormattedMessage id="HeroDrop.shareKit.download" />
              </a>
            ) : null}
            {state.status === 'ready' && state.canShare ? (
              <button type="button" className={css.secondary} onClick={share}>
                <FormattedMessage id="HeroDrop.shareKit.share" />
              </button>
            ) : null}
            <button type="button" className={css.secondary} onClick={copy}>
              <FormattedMessage id={copied ? 'HeroDrop.share.copied' : 'HeroDrop.share.copyLink'} />
            </button>
          </div>
          <span className={css.srOnly} role="status">
            {copied ? <FormattedMessage id="HeroDrop.share.copied" /> : null}
          </span>
        </div>
      </Modal>
    </>
  );
};

export default ShareKit;
