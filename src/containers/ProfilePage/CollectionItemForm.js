import React, { useEffect, useMemo, useState } from 'react';

import { useIntl } from '../../util/reactIntl';
import {
  COLLECTION_KEYS,
  COLLECTION_PRIVATE_KEYS,
  IDENTITY_KEYS,
  MAX_COLLECTION_PHOTOS,
  amountToText,
  parseAmount,
} from '../../util/capeswapCollection';

import { ResponsiveImage } from '../../components';

import css from './CollectionItemForm.module.css';

const MAX_TITLE = 120;
const MAX_DETAIL = 80;
// The Console condition option that asks for a grade
const GRADED = 'graded';

/**
 * CapeSwap: add or change a collection item. Photos, title, category, condition (and grade),
 * the item details that find its CapeSwap value (brand, line, item or set number, edition),
 * what the owner paid and their estimate of what it is worth. The details, what was paid and
 * the estimate are private: only the owner sees them.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.item the item to change; nothing for a new item
 * @param {Array<Object>} props.categories Console categories ({ id, name })
 * @param {Array<Object>} props.conditions the Console "Condition" options ({ option, label })
 * @param {Array<Object>?} props.grades the Console "Grade" options ({ option, label })
 * @param {boolean} props.showsValues the owner's "Show values" switch
 * @param {Function} props.onSave ({ values, keptImageIds, files }) => Promise
 * @param {Function} props.onRemove (item) => Promise
 * @param {Function} props.onCancel
 * @returns {JSX.Element}
 */
const CollectionItemForm = props => {
  const {
    item,
    categories,
    conditions,
    grades = [],
    showsValues,
    onSave,
    onRemove,
    onCancel,
  } = props;
  const intl = useIntl();
  const t = (id, values) => intl.formatMessage({ id: `HeroDrop.profile.form.${id}` }, values);

  const attributes = item?.attributes || {};
  const publicData = attributes.publicData || {};
  const privateData = attributes.privateData || {};

  // The start values are taken once, so typing is never undone by a page update
  const [title, setTitle] = useState(attributes.title || '');
  const [category, setCategory] = useState(publicData[COLLECTION_KEYS.category] || '');
  const [condition, setCondition] = useState(publicData[COLLECTION_KEYS.condition] || '');
  const [grade, setGrade] = useState(publicData[COLLECTION_KEYS.grade] || '');
  const [identity, setIdentity] = useState(() => {
    const saved = privateData[COLLECTION_PRIVATE_KEYS.itemIdentity] || {};
    return IDENTITY_KEYS.reduce((o, key) => ({ ...o, [key]: saved[key] || '' }), {});
  });
  const [paid, setPaid] = useState(amountToText(privateData[COLLECTION_PRIVATE_KEYS.paidPrice]));
  const [worth, setWorth] = useState(
    amountToText(privateData[COLLECTION_PRIVATE_KEYS.estimatedValue])
  );
  const [keptImages, setKeptImages] = useState(item?.images || []);
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [touched, setTouched] = useState(false);

  // Little previews of the new photos
  const previews = useMemo(() => files.map(file => ({ file, url: URL.createObjectURL(file) })), [
    files,
  ]);
  useEffect(() => () => previews.forEach(p => URL.revokeObjectURL(p.url)), [previews]);

  const paidAmount = parseAmount(paid);
  const worthAmount = parseAmount(worth);
  const titleMissing = title.trim().length === 0;
  const canSave = !titleMissing && paidAmount.valid && worthAmount.valid && !busy;
  const photoCount = keptImages.length + files.length;

  const handleFiles = e => {
    const chosen = Array.from(e.target.files || []).filter(f => /^image\//.test(f.type));
    const room = MAX_COLLECTION_PHOTOS - photoCount;
    setFiles([...files, ...chosen.slice(0, Math.max(0, room))]);
    e.target.value = '';
  };

  const handleSubmit = e => {
    e.preventDefault();
    setTouched(true);
    if (!canSave) {
      return;
    }
    setBusy(true);
    setFailed(null);
    onSave({
      values: {
        title: title.slice(0, MAX_TITLE),
        category: category || null,
        condition: condition || null,
        grade: condition === GRADED ? grade || null : null,
        identity,
        paidAmount: paidAmount.cents,
        valueAmount: worthAmount.cents,
      },
      keptImageIds: keptImages.map(i => i.id),
      files,
    }).catch(() => {
      setBusy(false);
      setFailed('save');
    });
  };

  const handleRemove = () => {
    setBusy(true);
    setFailed(null);
    onRemove(item).catch(() => {
      setBusy(false);
      setFailed('remove');
    });
  };

  return (
    <form className={css.root} onSubmit={handleSubmit} noValidate>
      <h2 className={css.heading}>{t(item ? 'editTitle' : 'addTitle')}</h2>

      <fieldset className={css.photos}>
        <legend className={css.label}>{t('photos')}</legend>
        <div className={css.thumbs}>
          {keptImages.map((image, i) => (
            <div className={css.thumb} key={image.id.uuid}>
              <ResponsiveImage
                rootClassName={css.thumbImage}
                alt={t('photoAlt', { number: i + 1 })}
                image={image}
                variants={['listing-card', 'listing-card-2x']}
                sizes="96px"
              />
              <button
                type="button"
                className={css.thumbRemove}
                onClick={() => setKeptImages(keptImages.filter(k => k.id.uuid !== image.id.uuid))}
                aria-label={t('removePhoto', { number: i + 1 })}
              >
                ×
              </button>
            </div>
          ))}
          {previews.map((p, i) => (
            <div className={css.thumb} key={p.url}>
              <img
                className={css.thumbImage}
                src={p.url}
                alt={t('photoAlt', { number: keptImages.length + i + 1 })}
              />
              <button
                type="button"
                className={css.thumbRemove}
                onClick={() => setFiles(files.filter(f => f !== p.file))}
                aria-label={t('removePhoto', { number: keptImages.length + i + 1 })}
              >
                ×
              </button>
            </div>
          ))}
          {photoCount < MAX_COLLECTION_PHOTOS ? (
            <label className={css.addPhoto}>
              <input
                className={css.fileInput}
                type="file"
                accept="image/*"
                multiple
                onChange={handleFiles}
              />
              <span aria-hidden="true" className={css.addPhotoPlus}>
                +
              </span>
              {t('addPhotos')}
            </label>
          ) : null}
        </div>
        <p className={css.help}>{t('photosHelp', { max: MAX_COLLECTION_PHOTOS })}</p>
      </fieldset>

      <label className={css.field}>
        <span className={css.label}>{t('title')}</span>
        <input
          className={css.input}
          type="text"
          value={title}
          maxLength={MAX_TITLE}
          onChange={e => setTitle(e.target.value)}
          placeholder={t('titlePlaceholder')}
          aria-invalid={touched && titleMissing}
          required
        />
        {touched && titleMissing ? <span className={css.error}>{t('titleRequired')}</span> : null}
      </label>

      <div className={css.row}>
        <label className={css.field}>
          <span className={css.label}>{t('category')}</span>
          <select
            className={css.input}
            value={category}
            onChange={e => setCategory(e.target.value)}
          >
            <option value="">{t('choose')}</option>
            {categories.map(c => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={css.field}>
          <span className={css.label}>{t('condition')}</span>
          <select
            className={css.input}
            value={condition}
            onChange={e => setCondition(e.target.value)}
          >
            <option value="">{t('choose')}</option>
            {conditions.map(c => (
              <option key={c.option} value={c.option}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {condition === GRADED && grades.length > 0 ? (
        <div className={css.row}>
          <label className={css.field}>
            <span className={css.label}>{t('grade')}</span>
            <select className={css.input} value={grade} onChange={e => setGrade(e.target.value)}>
              <option value="">{t('choose')}</option>
              {grades.map(g => (
                <option key={g.option} value={g.option}>
                  {g.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}

      <fieldset className={css.details}>
        <legend className={css.label}>{t('details')}</legend>
        <p className={css.help}>{t('detailsHelp')}</p>
        <div className={css.row}>
          {IDENTITY_KEYS.map(key => (
            <label className={css.field} key={key}>
              <span className={css.smallLabel}>{t(`detail.${key}`)}</span>
              <input
                className={css.input}
                type="text"
                value={identity[key]}
                maxLength={MAX_DETAIL}
                onChange={e => setIdentity({ ...identity, [key]: e.target.value })}
                placeholder={t(`detail.${key}Placeholder`)}
              />
            </label>
          ))}
        </div>
      </fieldset>

      <div className={css.row}>
        <label className={css.field}>
          <span className={css.label}>{t('paid')}</span>
          <span className={css.moneyInput}>
            <span aria-hidden="true">$</span>
            <input
              className={css.input}
              type="text"
              inputMode="decimal"
              value={paid}
              onChange={e => setPaid(e.target.value)}
              placeholder="0"
              aria-invalid={!paidAmount.valid}
            />
          </span>
          {!paidAmount.valid ? <span className={css.error}>{t('amountInvalid')}</span> : null}
        </label>
        <label className={css.field}>
          <span className={css.label}>{t('worth')}</span>
          <span className={css.moneyInput}>
            <span aria-hidden="true">$</span>
            <input
              className={css.input}
              type="text"
              inputMode="decimal"
              value={worth}
              onChange={e => setWorth(e.target.value)}
              placeholder="0"
              aria-invalid={!worthAmount.valid}
            />
          </span>
          {!worthAmount.valid ? <span className={css.error}>{t('amountInvalid')}</span> : null}
        </label>
      </div>

      <p className={css.note}>{t(showsValues ? 'privacyShared' : 'privacy')}</p>

      {failed ? (
        <p className={css.failed} role="alert">
          {t(failed === 'remove' ? 'removeFailed' : 'saveFailed')}
        </p>
      ) : null}

      <div className={css.buttons}>
        <button type="submit" className={css.save} disabled={busy}>
          {t(busy ? 'saving' : item ? 'save' : 'add')}
        </button>
        <button type="button" className={css.cancel} onClick={onCancel} disabled={busy}>
          {t('cancel')}
        </button>
      </div>

      {item ? (
        <div className={css.remove}>
          {confirmRemove ? (
            <>
              <p className={css.removeQuestion}>{t('removeQuestion')}</p>
              <div className={css.buttons}>
                <button
                  type="button"
                  className={css.removeYes}
                  onClick={handleRemove}
                  disabled={busy}
                >
                  {t('removeYes')}
                </button>
                <button
                  type="button"
                  className={css.cancel}
                  onClick={() => setConfirmRemove(false)}
                  disabled={busy}
                >
                  {t('removeNo')}
                </button>
              </div>
            </>
          ) : (
            <button type="button" className={css.removeLink} onClick={() => setConfirmRemove(true)}>
              {t('remove')}
            </button>
          )}
        </div>
      ) : null}
    </form>
  );
};

export default CollectionItemForm;
