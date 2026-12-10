import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import {
  BANNER_HEIGHT,
  BANNER_WIDTH,
  SHOP_MAX_PINNED,
  SHOP_NOTICE_MAX,
  cleanNotice,
  loadListingsToPin,
  noticeHasContact,
  removeShopBanner,
  saveShopLook,
  saveShopBanner,
  shopLookOf,
} from '../../util/capeswapShopMakeover';

import css from './CapeSwapShopMakeover.module.css';

const BANNER_TYPES = ['image/jpeg', 'image/png'];
// Sharetribe takes photos up to 20 MB
const BANNER_MAX_BYTES = 20 * 1024 * 1024;

/**
 * CapeSwap Shop makeover (22 features, 16), in profile settings: the seller adds a banner
 * photo, writes a one-line notice (up to 80 characters) and pins up to 4 listings to the top
 * of their shop.
 *
 * The banner is saved as soon as it is picked. The notice and the pins are saved with
 * "Save shop".
 *
 * @component
 * @param {Object?} props
 * @param {Function?} props.loadListings for tests: () => Promise<Array<{ id, title }>|null>
 * @returns {JSX.Element|null}
 */
const ShopMakeoverSettings = props => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const config = useConfiguration();
  const isOn = useFeature22('shopMakeover');
  const currentUser = useSelector(state => state.user?.currentUser);
  const userId = currentUser?.id?.uuid || null;
  const shop = shopLookOf(currentUser);
  const savedKey = JSON.stringify([shop.notice, shop.pinned]);

  const [notice, setNotice] = useState('');
  const [pinned, setPinned] = useState([]);
  const [listings, setListings] = useState(undefined); // undefined: loading, null: failed
  const [bannerState, setBannerState] = useState({ busy: false, status: null });
  const [saveState, setSaveState] = useState({ busy: false, status: null });

  // Start from what is saved, also after a save
  useEffect(() => {
    const [savedNotice, savedPinned] = JSON.parse(savedKey);
    setNotice(savedNotice);
    setPinned(savedPinned);
  }, [savedKey]);

  const { loadListings } = props;
  useEffect(() => {
    if (!isOn || !userId) {
      return undefined;
    }
    let active = true;
    const load = loadListings || (() => dispatch(loadListingsToPin(config)));
    load().then(found => {
      if (active) {
        setListings(found);
      }
    });
    return () => {
      active = false;
    };
  }, [isOn, userId]);

  if (!isOn || !userId) {
    return null;
  }

  const onPickBanner = e => {
    const file = e.target.files?.[0];
    // The same file can be picked again after a failure
    e.target.value = '';
    if (!file || bannerState.busy) {
      return;
    }
    if (!BANNER_TYPES.includes(file.type)) {
      setBannerState({ busy: false, status: 'HeroDrop.shop.settings.banner.wrongType' });
      return;
    }
    if (file.size > BANNER_MAX_BYTES) {
      setBannerState({ busy: false, status: 'HeroDrop.shop.settings.banner.tooLarge' });
      return;
    }
    setBannerState({ busy: true, status: 'HeroDrop.shop.settings.banner.saving' });
    dispatch(saveShopBanner(file)).then(answer =>
      setBannerState({
        busy: false,
        status: answer.ok
          ? 'HeroDrop.shop.settings.banner.saved'
          : answer.error === 'too-large'
          ? 'HeroDrop.shop.settings.banner.tooLarge'
          : 'HeroDrop.shop.settings.banner.failed',
      })
    );
  };
  const onRemoveBanner = () => {
    if (bannerState.busy) {
      return;
    }
    setBannerState({ busy: true, status: null });
    dispatch(removeShopBanner()).then(answer =>
      setBannerState({
        busy: false,
        status: answer.ok
          ? 'HeroDrop.shop.settings.banner.removed'
          : 'HeroDrop.shop.settings.banner.failed',
      })
    );
  };

  const noticeLength = cleanNotice(notice, 1000).length;
  const hasContact = noticeHasContact(notice);
  const togglePin = id => {
    setSaveState({ busy: false, status: null });
    setPinned(now =>
      now.includes(id)
        ? now.filter(p => p !== id)
        : now.length < SHOP_MAX_PINNED
        ? [...now, id]
        : now
    );
  };
  // A pinned listing that sold or closed is not in the list any more: saving drops it
  const pinnedInList = listings ? pinned.filter(id => listings.some(l => l.id === id)) : pinned;
  const isFull = pinnedInList.length >= SHOP_MAX_PINNED;
  const hasChanges =
    JSON.stringify([cleanNotice(notice), pinnedInList]) !==
    JSON.stringify([shop.notice, shop.pinned]);

  const onSave = e => {
    e.preventDefault();
    if (saveState.busy || hasContact) {
      return;
    }
    setSaveState({ busy: true, status: null });
    dispatch(saveShopLook({ notice, pinned: pinnedInList })).then(answer =>
      setSaveState({
        busy: false,
        status: answer.ok ? 'HeroDrop.shop.settings.saved' : 'HeroDrop.shop.settings.failed',
      })
    );
  };

  return (
    <section className={css.settings} aria-labelledby="shop-makeover-title">
      <h2 id="shop-makeover-title" className={css.settingsTitle}>
        <FormattedMessage id="HeroDrop.shop.settings.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.shop.settings.intro" />
      </p>

      <h3 className={css.partTitle}>
        <FormattedMessage id="HeroDrop.shop.settings.banner.title" />
      </h3>
      {shop.banner ? (
        <img
          className={css.bannerPreview}
          src={shop.banner.small}
          width={BANNER_WIDTH}
          height={BANNER_HEIGHT}
          alt={intl.formatMessage({ id: 'HeroDrop.shop.settings.banner.previewAlt' })}
        />
      ) : null}
      <p className={css.help} id="shop-banner-help">
        <FormattedMessage id="HeroDrop.shop.settings.banner.help" />
      </p>
      <div className={css.buttons}>
        <input
          id="shop-banner-file"
          className={css.fileInput}
          type="file"
          accept={BANNER_TYPES.join(',')}
          onChange={onPickBanner}
          disabled={bannerState.busy}
          aria-describedby="shop-banner-help"
        />
        <label className={css.fileButton} htmlFor="shop-banner-file">
          <FormattedMessage
            id={
              shop.banner
                ? 'HeroDrop.shop.settings.banner.change'
                : 'HeroDrop.shop.settings.banner.add'
            }
          />
        </label>
        {shop.banner ? (
          <button
            type="button"
            className={css.plainButton}
            onClick={onRemoveBanner}
            disabled={bannerState.busy}
          >
            <FormattedMessage id="HeroDrop.shop.settings.banner.remove" />
          </button>
        ) : null}
      </div>
      <p className={css.status} role="status">
        {bannerState.status ? intl.formatMessage({ id: bannerState.status }) : null}
      </p>

      <form className={css.form} onSubmit={onSave}>
        <h3 className={css.partTitle}>
          <label htmlFor="shop-notice">
            <FormattedMessage id="HeroDrop.shop.settings.notice.title" />
          </label>
        </h3>
        <input
          id="shop-notice"
          className={css.input}
          type="text"
          value={notice}
          maxLength={SHOP_NOTICE_MAX}
          onChange={e => {
            setNotice(e.target.value);
            setSaveState({ busy: false, status: null });
          }}
          aria-describedby="shop-notice-help"
          aria-invalid={hasContact}
          autoComplete="off"
        />
        <p className={css.help} id="shop-notice-help">
          <FormattedMessage
            id="HeroDrop.shop.settings.notice.help"
            values={{ count: noticeLength, max: SHOP_NOTICE_MAX }}
          />
        </p>
        {hasContact ? (
          <p className={css.error} role="alert">
            <FormattedMessage id="HeroDrop.shop.settings.notice.contact" />
          </p>
        ) : null}

        <fieldset className={css.pins}>
          <legend className={css.partTitle}>
            <FormattedMessage id="HeroDrop.shop.settings.pins.title" />
          </legend>
          <p className={css.help}>
            <FormattedMessage
              id="HeroDrop.shop.settings.pins.help"
              values={{ count: pinnedInList.length, max: SHOP_MAX_PINNED }}
            />
          </p>
          {listings === undefined ? (
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.shop.settings.pins.loading" />
            </p>
          ) : listings === null ? (
            <p className={css.error}>
              <FormattedMessage id="HeroDrop.shop.settings.pins.failed" />
            </p>
          ) : listings.length === 0 ? (
            <p className={css.text}>
              <FormattedMessage id="HeroDrop.shop.settings.pins.none" />
            </p>
          ) : (
            <ul className={css.pinList}>
              {listings.map(l => {
                const checked = pinned.includes(l.id);
                return (
                  <li key={l.id} className={css.pinItem}>
                    <label className={css.pinLabel}>
                      <input
                        type="checkbox"
                        className={css.pinBox}
                        checked={checked}
                        disabled={!checked && isFull}
                        onChange={() => togglePin(l.id)}
                      />
                      <span className={css.pinTitle}>{l.title}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>

        <button
          type="submit"
          className={css.saveButton}
          disabled={saveState.busy || hasContact || !hasChanges}
        >
          <FormattedMessage id="HeroDrop.shop.settings.save" />
        </button>
        <p className={css.status} role="status">
          {saveState.status ? intl.formatMessage({ id: saveState.status }) : null}
        </p>
      </form>
    </section>
  );
};

export default ShopMakeoverSettings;
