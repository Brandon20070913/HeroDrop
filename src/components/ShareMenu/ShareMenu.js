import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { useIntl } from '../../util/reactIntl';
import { canUseShareSheet, copyText, shareTargets } from '../../util/capeswapShare';

import css from './ShareMenu.module.css';

const COPIED_MS = 2500;

/**
 * CapeSwap: a share button. On a phone it opens the phone's own share sheet. On a computer it
 * opens a small menu: Copy link ("Link copied"), X, Facebook and Reddit.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {('light'|'dark')?} props.tone white with a dark outline, or dark
 * @param {string} props.label the button's words
 * @param {string} props.url the link to share
 * @param {string} props.text a short line to go with the link
 * @param {string} props.menuId a unique ID for the menu
 * @returns {JSX.Element}
 */
const ShareMenu = props => {
  const { className, tone = 'light', label, url, text, menuId } = props;
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef(null);
  const firstItemRef = useRef(null);
  const buttonRef = useRef(null);

  // Close on a click outside, or with Escape
  useEffect(() => {
    if (!open) {
      return undefined;
    }
    const onDown = e => {
      if (rootRef.current && !rootRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = e => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    firstItemRef.current?.focus();
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!copied) {
      return undefined;
    }
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  const handleClick = () => {
    if (canUseShareSheet()) {
      window.navigator.share({ title: text, text, url }).catch(() => {
        // The person closed the share sheet: nothing to do
      });
      return;
    }
    setOpen(!open);
  };

  const handleCopy = () => {
    copyText(url).then(ok => setCopied(ok));
  };

  const targets = shareTargets({ url, text });

  return (
    <div className={classNames(css.root, className)} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={classNames(css.button, tone === 'dark' ? css.dark : css.light)}
        aria-expanded={open}
        aria-controls={menuId}
        onClick={handleClick}
      >
        {label}
      </button>
      {open ? (
        <div className={css.menu} id={menuId}>
          <button
            ref={firstItemRef}
            type="button"
            className={css.item}
            onClick={handleCopy}
            aria-live="polite"
          >
            <svg className={css.icon} viewBox="0 0 24 24" aria-hidden="true">
              <rect x="8" y="8" width="12" height="12" rx="2.5" />
              <path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" />
            </svg>
            {intl.formatMessage({
              id: copied ? 'HeroDrop.share.copied' : 'HeroDrop.share.copyLink',
            })}
          </button>
          {targets.map(t => (
            <a
              key={t.id}
              className={css.item}
              href={t.href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
            >
              <span className={css.mark} aria-hidden="true">
                {t.id === 'x' ? 'X' : t.id === 'facebook' ? 'f' : 'r'}
              </span>
              {intl.formatMessage({ id: `HeroDrop.share.${t.id}` })}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
};

export default ShareMenu;
