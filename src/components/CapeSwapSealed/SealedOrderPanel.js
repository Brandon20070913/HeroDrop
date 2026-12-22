import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { prepareProofPhoto, PROOF_ACCEPT, withTimeout } from '../../util/capeswapPhotos';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import {
  claimResultOf,
  claimsRefusalOf,
  fetchBuyerRecord,
  fetchClaimsEvidence,
  isClaimsTx,
  saveBoxSticker,
  uploadClaimsFile,
} from '../../util/capeswapSealed';
import * as claimsCore from '../../util/capeswapClaimsCore';
import * as sealedCore from '../../util/capeswapSealedCore';
import { FORM_CARRIERS } from '../../util/capeswapPayoutAfterDeliveryCore';
import { PAID_STEPS } from '../../util/capeswapOffersCore';
import { addMarketplaceEntities } from '../../ducks/marketplaceData.duck';
import settings from '../../config/configSealedProtection';
import antiSwapSettings from '../../config/configAntiSwap';
import * as antiSwapCore from '../../util/capeswapAntiSwapCore';
import { lockedNumbersStateOf } from '../../util/capeswapAntiScamCore';
import antiScamSettings from '../../config/configAntiScam';
import * as orderCore from '../../util/capeswapOrderProtectionCore';
import { originalDetailsHeaderOf } from '../../util/capeswapOriginalPhoto';
import {
  ArrivalWeight,
  DropOffPart,
  LockedNumbersCard,
  ReturnLabelMaker,
} from '../CapeSwapAntiScam/AntiScamParts';
import {
  BankDisputeNote,
  ReturnStampCard,
  StampCompare,
  WeightAuditWarning,
} from '../CapeSwapProtection/OrderProtectionParts';
import DeliveryLockCard from '../CapeSwapProtection/DeliveryLockCard';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';
import css from './CapeSwapSealed.module.css';

// The element "I've shipped this order" sends the seller to while box photos are missing
export const BOX_PHOTOS_ELEMENT_ID = 'capeswap-box-photos';
// Anti-swap round 2: the same for the packing photos of an open item of $150 or more
export const PACKING_PHOTOS_ELEMENT_ID = 'capeswap-packing-photos';

// The order again from Sharetribe, so the page knows what was saved (the ship button)
const reloadOrder = txId => (dispatch, getState, sdk) =>
  sdk?.transactions
    ? sdk.transactions
        .show({ id: txId }, { expand: true })
        .then(response => dispatch(addMarketplaceEntities(response)))
        .catch(() => null)
    : Promise.resolve(null);

const PREPARE_MS = 45 * 1000;
const SEND_MS = 120 * 1000;
const S = claimsCore.STATES;
const T = name => `transition/${name}`;
// The steps after which the item is with the buyer (anti-swap round 2: the video reminder)
const DELIVERED_STEPS = [
  'transition/mark-delivered',
  'transition/operator-mark-delivered',
  'transition/operator-mark-carrier-delivered',
];

// The message for each kind of failure (CapeSwapSealed.error.*)
const ERRORS = [
  'busy',
  'conflict',
  'failed',
  'photo-type',
  'setup-needed',
  'timeout',
  'too-large',
  'label-needed',
  'return-proof-needed',
  'tracking-carrier',
  'tracking-number',
  'video-link',
  // Anti-scam layers 3 and 4
  'account-review',
  'capeswap-label-needed',
  'weight',
  // Protection suite: the factory stamp, a bank dispute, the carrier weights, CapeSwap labels
  'stamp-unclear',
  'stamp-needed',
  'bank-dispute',
  'weight-mismatch',
  'capeswap-ship-label-needed',
];
const errorKeyOf = code => {
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  if (code === 'not-found' || code === 'not-allowed' || code === 'not-open') {
    return 'conflict';
  }
  return ERRORS.includes(code) ? code : 'failed';
};

const Err = ({ code }) =>
  code ? (
    <p className={firstsCss.requestError} role="alert">
      <FormattedMessage id={`CapeSwapSealed.error.${errorKeyOf(code)}`} />
    </p>
  ) : null;

// A date some days after a time, for "Due by ..."
const dueDate = (intl, fromIso, days, dayMs) => {
  const from = fromIso ? new Date(fromIso).getTime() : NaN;
  if (!Number.isFinite(from)) {
    return null;
  }
  const at = new Date(from + days * (dayMs || 24 * 60 * 60 * 1000));
  return dayMs && dayMs < 60 * 60 * 1000
    ? intl.formatTime(at, { hour: 'numeric', minute: '2-digit' })
    : intl.formatDate(at, { weekday: 'short', month: 'short', day: 'numeric' });
};

/**
 * Picks a file, prepares a photo (smaller, no location) or passes a PDF through, and sends it.
 */
const useUpload = ({ transactionId, onDone, antiSwap = false }) => {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const send = async (file, kind, { allowPdf = false } = {}) => {
    if (!file) {
      return;
    }
    setBusy(kind);
    setError(null);
    try {
      let prepared = file;
      const isPdf = allowPdf && file.type === 'application/pdf';
      // Anti-swap round 2, gap 3: the original photo's fingerprint and details, read before
      // the photo is made smaller
      const original = antiSwap && !isPdf ? await originalDetailsHeaderOf(file) : null;
      if (!isPdf) {
        try {
          prepared = (await withTimeout(prepareProofPhoto(file), PREPARE_MS)).file;
        } catch (e) {
          setError(['photo-type', 'too-large', 'timeout'].includes(e?.code) ? e.code : 'failed');
          return;
        }
      }
      const got = await withTimeout(
        uploadClaimsFile({ transactionId, kind, file: prepared, original }),
        SEND_MS
      );
      if (!got.ok) {
        setError(got.error || 'failed');
        return;
      }
      onDone(got.evidence);
    } catch (e) {
      setError(e?.code || 'failed');
    } finally {
      setBusy(null);
    }
  };
  return { busy, error, send };
};

const FileButton = ({ id, labelId, busy, disabled, accept, onFile, primary }) => (
  <span>
    <input
      id={id}
      className={firstsCss.returnFileInput}
      type="file"
      accept={accept}
      disabled={disabled || busy}
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = '';
        onFile(file);
      }}
    />
    <label
      htmlFor={id}
      className={primary ? firstsCss.requestSend : firstsCss.returnButtonSmall}
      aria-disabled={disabled || busy ? 'true' : undefined}
    >
      <FormattedMessage id={busy ? 'CapeSwapSealed.sending' : labelId} />
    </label>
  </span>
);

// ================ Fix 2: photos of the sealed box ================ //

const BoxPhotosCard = props => {
  const { evidence, isSeller, waitsToShip, transactionId, onEvidence } = props;
  const intl = useIntl();
  const box = evidence?.boxPhotos;
  const upload = useUpload({ transactionId, onDone: onEvidence, antiSwap: !!evidence?.antiSwap });
  const [sticker, setSticker] = useState(box?.sticker || '');
  const [stickerState, setStickerState] = useState(null);
  if (!box) {
    return null;
  }
  const savedCount = box.slots.filter(s => s.saved).length;
  const canAdd = isSeller && waitsToShip;
  if (!canAdd && savedCount === 0) {
    return waitsToShip && !isSeller ? (
      <section className={firstsCss.weatherPanel}>
        <h3 className={css.title}>
          <FormattedMessage id="CapeSwapSealed.box.title" />
        </h3>
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapSealed.box.buyerWaiting" />
        </p>
      </section>
    ) : null;
  }
  const hasEdition = box.slots.some(s => s.slot === 'edition' && !s.optional);
  // Protection suite 2.2: the factory stamp. The buyer is told about it and doesn't get the photo.
  const stamp = box.slots.find(s => s.slot === orderCore.LOT_SLOT);
  const isHidden = s => s.slot === orderCore.LOT_SLOT && !isSeller;

  const onSaveSticker = async () => {
    setStickerState('busy');
    const got = await saveBoxSticker({ transactionId, sticker });
    if (got.ok) {
      setStickerState('saved');
      onEvidence(got.evidence);
    } else {
      setStickerState(got.reason === 'sticker' ? 'sticker' : got.error || 'failed');
    }
  };

  return (
    <section
      id={BOX_PHOTOS_ELEMENT_ID}
      className={firstsCss.weatherPanel}
      aria-label={intl.formatMessage({ id: 'CapeSwapSealed.box.title' })}
      tabIndex={-1}
    >
      <h3 className={css.title}>
        <FormattedMessage id="CapeSwapSealed.box.title" />
      </h3>
      {canAdd ? (
        <>
          <p className={firstsCss.headsUpLine}>
            <FormattedMessage id="CapeSwapSealed.box.sellerIntro" />
          </p>
          {hasEdition ? (
            <p className={firstsCss.headsUpLine}>
              <FormattedMessage id="CapeSwapSealed.box.edition" />
            </p>
          ) : null}
          {stamp ? (
            <p className={firstsCss.headsUpLine}>
              <FormattedMessage id="CapeSwapProtection.order.stamp.seller" />{' '}
              <FormattedMessage id="CapeSwapProtection.order.stamp.where" />
            </p>
          ) : null}
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.box.help" />
          </p>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.box.protects" />
          </p>
        </>
      ) : (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapSealed.box.buyerIntro" />
          {stamp?.saved && !isSeller ? (
            <>
              {' '}
              <FormattedMessage id="CapeSwapProtection.order.stamp.buyerKept" />
            </>
          ) : null}
        </p>
      )}
      <ul className={css.slots}>
        {box.slots
          .filter(s => (canAdd || s.saved) && !isHidden(s))
          .map(s => {
            const name = intl.formatMessage({ id: `CapeSwapSealed.box.slot.${s.slot}` });
            return (
              <li key={s.slot} className={css.slot}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    <img className={css.slotImage} src={s.url} alt={name} />
                  </a>
                ) : (
                  <span className={css.slotEmpty}>
                    <FormattedMessage
                      id={s.saved ? 'CapeSwapSealed.box.noLink' : 'CapeSwapSealed.box.empty'}
                    />
                  </span>
                )}
                <p className={css.slotName}>
                  {name}
                  {s.optional ? (
                    <>
                      {' '}
                      <FormattedMessage id="CapeSwapSealed.box.optional" />
                    </>
                  ) : null}
                  {s.saved ? (
                    <span className={css.slotSaved}>
                      {' · '}
                      <FormattedMessage id="CapeSwapSealed.box.saved" />
                    </span>
                  ) : null}
                </p>
                {canAdd ? (
                  <FileButton
                    id={`${BOX_PHOTOS_ELEMENT_ID}-${s.slot}`}
                    labelId={s.saved ? 'CapeSwapSealed.box.replace' : 'CapeSwapSealed.box.add'}
                    busy={upload.busy === `box-${s.slot}`}
                    disabled={!!upload.busy}
                    accept={PROOF_ACCEPT}
                    onFile={file => upload.send(file, `box-${s.slot}`)}
                  />
                ) : null}
              </li>
            );
          })}
      </ul>
      <Err code={upload.error} />
      {canAdd ? (
        box.done ? (
          <p className={css.success} role="status">
            <FormattedMessage id="CapeSwapSealed.box.done" />
          </p>
        ) : (
          <p className={firstsCss.checkoutHint} role="status">
            <FormattedMessage
              id="CapeSwapSealed.box.missing"
              values={{ count: box.missing.length }}
            />
          </p>
        )
      ) : null}
      {canAdd ? (
        <div className={css.field}>
          <label className={css.label} htmlFor={`${BOX_PHOTOS_ELEMENT_ID}-sticker`}>
            <FormattedMessage id="CapeSwapSealed.box.stickerLabel" />
          </label>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.box.stickerHint" />
          </p>
          <input
            id={`${BOX_PHOTOS_ELEMENT_ID}-sticker`}
            className={css.input}
            type="text"
            maxLength={settings.stickerMax}
            value={sticker}
            onChange={e => {
              setSticker(e.target.value);
              setStickerState(null);
            }}
          />
          <div className={firstsCss.requestButtons}>
            <button
              type="button"
              className={firstsCss.returnButtonSmall}
              disabled={stickerState === 'busy'}
              onClick={onSaveSticker}
            >
              <FormattedMessage id="CapeSwapSealed.box.stickerSave" />
            </button>
          </div>
          {stickerState === 'saved' ? (
            <p className={css.success} role="status">
              <FormattedMessage id="CapeSwapSealed.box.stickerSaved" />
            </p>
          ) : stickerState === 'sticker' ? (
            <p className={firstsCss.requestError} role="alert">
              <FormattedMessage id="CapeSwapSealed.box.stickerBad" />
            </p>
          ) : stickerState && stickerState !== 'busy' ? (
            <Err code={stickerState} />
          ) : null}
        </div>
      ) : box.sticker ? (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage
            id="CapeSwapSealed.box.stickerShown"
            values={{ sticker: box.sticker }}
          />
        </p>
      ) : null}
    </section>
  );
};

// ================ Anti-swap round 2, gap 1: packing photos of an open item ================ //

const PackingPhotosCard = props => {
  const { evidence, isSeller, waitsToShip, transactionId, onEvidence } = props;
  const intl = useIntl();
  const packing = evidence?.packingPhotos;
  const upload = useUpload({ transactionId, onDone: onEvidence, antiSwap: true });
  const [tag, setTag] = useState(packing?.tag || '');
  const [tagState, setTagState] = useState(null);
  if (!packing) {
    return null;
  }
  const savedCount = packing.slots.filter(s => s.saved).length;
  const canAdd = isSeller && waitsToShip && packing.needed;
  if (!canAdd && savedCount === 0) {
    return waitsToShip && !isSeller ? (
      <section className={firstsCss.weatherPanel}>
        <h3 className={css.title}>
          <FormattedMessage id="CapeSwapAntiSwap.packing.title" />
        </h3>
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapAntiSwap.packing.buyerWaiting" />
        </p>
      </section>
    ) : null;
  }

  const onSaveTag = async () => {
    setTagState('busy');
    const got = await saveBoxSticker({ transactionId, sticker: tag, target: 'packing' });
    if (got.ok) {
      setTagState('saved');
      onEvidence(got.evidence);
    } else {
      setTagState(got.reason === 'sticker' ? 'sticker' : got.error || 'failed');
    }
  };
  const tagId = `${PACKING_PHOTOS_ELEMENT_ID}-tag`;

  return (
    <section
      id={PACKING_PHOTOS_ELEMENT_ID}
      className={firstsCss.weatherPanel}
      aria-label={intl.formatMessage({ id: 'CapeSwapAntiSwap.packing.title' })}
      tabIndex={-1}
    >
      <h3 className={css.title}>
        <FormattedMessage id="CapeSwapAntiSwap.packing.title" />
      </h3>
      {canAdd ? (
        <>
          <p className={firstsCss.headsUpLine}>
            <FormattedMessage id="CapeSwapAntiSwap.packing.sellerIntro" />
          </p>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapAntiSwap.packing.help" />
          </p>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapAntiSwap.packing.protects" />
          </p>
        </>
      ) : (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapAntiSwap.packing.buyerIntro" />
        </p>
      )}
      <ul className={css.slots}>
        {packing.slots
          .filter(s => canAdd || s.saved)
          .map(s => {
            const name = intl.formatMessage({ id: `CapeSwapAntiSwap.packing.slot.${s.slot}` });
            return (
              <li key={s.slot} className={css.slot}>
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    <img className={css.slotImage} src={s.url} alt={name} />
                  </a>
                ) : (
                  <span className={css.slotEmpty}>
                    <FormattedMessage
                      id={s.saved ? 'CapeSwapSealed.box.noLink' : 'CapeSwapSealed.box.empty'}
                    />
                  </span>
                )}
                <p className={css.slotName}>
                  {name}
                  {s.saved ? (
                    <span className={css.slotSaved}>
                      {' · '}
                      <FormattedMessage id="CapeSwapSealed.box.saved" />
                    </span>
                  ) : null}
                </p>
                {canAdd ? (
                  <FileButton
                    id={`${PACKING_PHOTOS_ELEMENT_ID}-${s.slot}`}
                    labelId={s.saved ? 'CapeSwapSealed.box.replace' : 'CapeSwapSealed.box.add'}
                    busy={upload.busy === `pack-${s.slot}`}
                    disabled={!!upload.busy}
                    accept={PROOF_ACCEPT}
                    onFile={file => upload.send(file, `pack-${s.slot}`)}
                  />
                ) : null}
              </li>
            );
          })}
      </ul>
      <Err code={upload.error} />
      {canAdd ? (
        packing.done ? (
          <p className={css.success} role="status">
            <FormattedMessage id="CapeSwapAntiSwap.packing.done" />
          </p>
        ) : (
          <p className={firstsCss.checkoutHint} role="status">
            <FormattedMessage
              id="CapeSwapSealed.box.missing"
              values={{ count: packing.missing.length }}
            />
          </p>
        )
      ) : null}
      {canAdd ? (
        <div className={css.field}>
          <label className={css.label} htmlFor={tagId}>
            <FormattedMessage id="CapeSwapAntiSwap.packing.tagLabel" />
          </label>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapAntiSwap.packing.tagHint" />
          </p>
          <input
            id={tagId}
            className={css.input}
            type="text"
            maxLength={antiSwapSettings.tagMax}
            value={tag}
            onChange={e => {
              setTag(e.target.value);
              setTagState(null);
            }}
          />
          <div className={firstsCss.requestButtons}>
            <button
              type="button"
              className={firstsCss.returnButtonSmall}
              disabled={tagState === 'busy'}
              onClick={onSaveTag}
            >
              <FormattedMessage id="CapeSwapSealed.box.stickerSave" />
            </button>
          </div>
          {tagState === 'saved' ? (
            <p className={css.success} role="status">
              <FormattedMessage id="CapeSwapSealed.box.stickerSaved" />
            </p>
          ) : tagState === 'sticker' ? (
            <p className={firstsCss.requestError} role="alert">
              <FormattedMessage id="CapeSwapSealed.box.stickerBad" />
            </p>
          ) : tagState && tagState !== 'busy' ? (
            <Err code={tagState} />
          ) : null}
        </div>
      ) : packing.tag ? (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapAntiSwap.packing.tagShown" values={{ tag: packing.tag }} />
        </p>
      ) : null}
    </section>
  );
};

// ================ Fix 3: the return ================ //

const VideoField = ({ id, value, onChange, labelId }) => (
  <div className={css.field}>
    <label className={css.label} htmlFor={id}>
      <FormattedMessage id={labelId} />
    </label>
    <p className={firstsCss.checkoutHint}>
      <FormattedMessage id="CapeSwapSealed.video.hint" />
    </p>
    <input
      id={id}
      className={css.input}
      type="url"
      inputMode="url"
      maxLength={settings.videoLinkMax}
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  </div>
);

// The return steps with their own words while returns ship only on CapeSwap labels
const LABEL_ONLY_TEXTS = [
  'return-label-due.seller',
  'return-label-due.buyer',
  'return-requested.buyer',
  'return-requested.seller',
];

const ReturnCard = props => {
  const { evidence, isSeller, transactionId, onEvidence, runStep } = props;
  const intl = useIntl();
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const [carrier, setCarrier] = useState('');
  const [number, setNumber] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [note, setNote] = useState('');
  const upload = useUpload({ transactionId, onDone: onEvidence, antiSwap: !!evidence?.antiSwap });
  const state = evidence?.claimState;
  if (!claimsCore.RETURN_STATES.includes(state)) {
    return null;
  }
  const dayMs = evidence.dayMs;
  const since = evidence.lastTransitionedAt;
  const due = days => dueDate(intl, since, days, dayMs);
  const days = settings.days;
  const role = isSeller ? 'seller' : 'buyer';
  // Anti-scam layer 4: the steps' own words while returns ship only on CapeSwap labels
  const textPrefix =
    evidence.antiScam?.labelReturns && LABEL_ONLY_TEXTS.includes(`${state}.${role}`)
      ? 'CapeSwapAntiScam.return'
      : 'CapeSwapSealed.return';

  const step = async (name, extras = {}) => {
    setBusy(name);
    setError(null);
    const refusal = await runStep(T(name), extras);
    setBusy(null);
    if (refusal) {
      setError(refusal);
    }
  };

  const label = evidence.returnLabel;
  // Anti-scam layer 4: returns only on CapeSwap labels
  const labelOnly = !!evidence.antiScam?.labelReturns;
  const tracking = evidence.returnTracking;
  const check = evidence.returnCheck;
  const videoOk = !videoUrl || !!sealedCore.videoLinkOf(videoUrl);

  return (
    <section className={firstsCss.weatherPanel} aria-live="polite">
      <h3 className={css.title}>
        <FormattedMessage id={`${textPrefix}.${state}.${role}.title`} />
      </h3>
      <p className={firstsCss.headsUpLine}>
        <FormattedMessage
          id={`${textPrefix}.${state}.${role}.body`}
          values={{
            labelDue: due(days.returnLabel),
            shipBy: due(days.returnShip),
            checkBy: due(days.returnCheck),
            carrier: tracking?.carrier
              ? intl.formatMessage({ id: `HeroDrop.launch.ship.carrier.${tracking.carrier}` })
              : '',
            number: tracking?.number || '',
          }}
        />
      </p>

      {/* Anti-scam layer 4: the seller makes the CapeSwap return label (no upload) */}
      {state === S.RETURN_LABEL_DUE && isSeller && labelOnly ? (
        <>
          <ReturnLabelMaker
            evidence={evidence}
            transactionId={transactionId}
            onEvidence={onEvidence}
          />
          {label?.capeswap ? (
            <div className={firstsCss.requestButtons}>
              <button
                type="button"
                className={firstsCss.requestSend}
                disabled={!!busy}
                onClick={() => step('add-return-label')}
              >
                <FormattedMessage
                  id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapSealed.return.labelSend'}
                />
              </button>
            </div>
          ) : null}
        </>
      ) : null}

      {/* The seller adds the prepaid return label */}
      {state === S.RETURN_LABEL_DUE && isSeller && !labelOnly ? (
        <>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.return.labelHint" />
          </p>
          {label ? (
            <p className={css.success}>
              <FormattedMessage id="CapeSwapSealed.return.labelSaved" />{' '}
              {label.url ? (
                <a className={css.link} href={label.url} target="_blank" rel="noopener noreferrer">
                  <FormattedMessage id="CapeSwapSealed.return.labelOpen" />
                </a>
              ) : null}
            </p>
          ) : null}
          <div className={firstsCss.requestButtons}>
            <FileButton
              id="capeswap-return-label"
              labelId={
                label ? 'CapeSwapSealed.return.labelReplace' : 'CapeSwapSealed.return.labelAdd'
              }
              busy={upload.busy === 'return-label'}
              disabled={!!upload.busy || !!busy}
              accept="application/pdf,image/*,.heic,.heif"
              onFile={file => upload.send(file, 'return-label', { allowPdf: true })}
            />
            <button
              type="button"
              className={firstsCss.requestSend}
              disabled={!label || !!busy}
              onClick={() => step('add-return-label')}
            >
              <FormattedMessage
                id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapSealed.return.labelSend'}
              />
            </button>
          </div>
          <Err code={upload.error} />
        </>
      ) : null}

      {/* Anti-scam layer 4: the buyer drops the box off with the CapeSwap label (no tracking
          to type) */}
      {state === S.RETURN_REQUESTED && !isSeller && labelOnly && label?.capeswap ? (
        <DropOffPart
          evidence={evidence}
          busy={busy}
          onShipped={extras => step('mark-return-shipped', extras)}
        />
      ) : null}

      {/* The buyer ships it back with tracking */}
      {state === S.RETURN_REQUESTED && !isSeller && !(labelOnly && label?.capeswap) ? (
        <>
          {label?.url ? (
            <p className={firstsCss.headsUpLine}>
              <a className={css.link} href={label.url} target="_blank" rel="noopener noreferrer">
                <FormattedMessage id="CapeSwapSealed.return.labelOpen" />
              </a>
            </p>
          ) : null}
          <div className={css.field}>
            <label className={css.label} htmlFor="capeswap-return-carrier">
              <FormattedMessage id="HeroDrop.launch.ship.carrierLabel" />
            </label>
            <select
              id="capeswap-return-carrier"
              className={css.input}
              value={carrier}
              onChange={e => setCarrier(e.target.value)}
            >
              <option value="" disabled>
                {intl.formatMessage({ id: 'HeroDrop.launch.ship.carrierPlaceholder' })}
              </option>
              {FORM_CARRIERS.map(c => (
                <option key={c} value={c}>
                  {intl.formatMessage({ id: `HeroDrop.launch.ship.carrier.${c}` })}
                </option>
              ))}
            </select>
          </div>
          <div className={css.field}>
            <label className={css.label} htmlFor="capeswap-return-number">
              <FormattedMessage id="CapeSwapSealed.return.trackingLabel" />
            </label>
            <input
              id="capeswap-return-number"
              className={css.input}
              type="text"
              autoComplete="off"
              value={number}
              onChange={e => setNumber(e.target.value)}
            />
          </div>
          <div className={firstsCss.requestButtons}>
            <button
              type="button"
              className={firstsCss.requestSend}
              disabled={!carrier || !number.trim() || !!busy}
              onClick={() => step('mark-return-shipped', { carrier, number: number.trim() })}
            >
              <FormattedMessage
                id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapSealed.return.shippedButton'}
              />
            </button>
          </div>
        </>
      ) : null}

      {/* Protection suite: what doesn't fit between what went out and what came back */}
      {isSeller && [S.RETURN_SHIPPED, S.RETURN_DELIVERED, S.RETURN_REVIEW].includes(state) ? (
        <>
          <WeightAuditWarning audit={evidence.weightAudit} state={state} />
          <StampCompare stamp={evidence.returnStamp} />
        </>
      ) : null}

      {/* Anti-scam layer 1: the seller weighs the box before opening it */}
      {(state === S.RETURN_SHIPPED || state === S.RETURN_DELIVERED) && isSeller ? (
        <ArrivalWeight
          evidence={evidence}
          transactionId={transactionId}
          onWeights={nextWeights => onEvidence({ ...evidence, weights: nextWeights })}
        />
      ) : null}

      {/* Anti-scam layer 2: the numbers frozen at checkout, to compare with the item */}
      {state === S.RETURN_DELIVERED && isSeller ? (
        <LockedNumbersCard
          numbers={evidence.lockedNumbers}
          noteId="CapeSwapAntiScam.numbers.compareNote"
        />
      ) : null}

      {/* The seller says the return arrived (when tracking can't tell) */}
      {state === S.RETURN_SHIPPED && isSeller && !evidence.weightAudit?.held ? (
        <div className={firstsCss.requestButtons}>
          <button
            type="button"
            className={firstsCss.requestSend}
            disabled={!!busy}
            onClick={() => step('mark-return-received')}
          >
            <FormattedMessage
              id={busy ? 'CapeSwapSealed.sending' : 'CapeSwapSealed.return.receivedButton'}
            />
          </button>
        </div>
      ) : null}

      {/* The seller checks the return */}
      {state === S.RETURN_DELIVERED && isSeller ? (
        <>
          <VideoField
            id="capeswap-return-video"
            labelId="CapeSwapSealed.return.checkVideoLabel"
            value={videoUrl}
            onChange={setVideoUrl}
          />
          {!videoOk ? (
            <p className={firstsCss.requestError} role="alert">
              <FormattedMessage id="CapeSwapSealed.error.video-link" />
            </p>
          ) : null}
          {(check?.photos || []).length > 0 ? (
            <ul className={css.slots}>
              {check.photos.map((p, i) => (
                <li key={`${p.at}-${i}`} className={css.slot}>
                  {p.url ? (
                    <img
                      className={css.slotImage}
                      src={p.url}
                      alt={intl.formatMessage({ id: 'CapeSwapSealed.return.photoAlt' })}
                    />
                  ) : (
                    <span className={css.slotEmpty}>
                      <FormattedMessage id="CapeSwapSealed.box.noLink" />
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          <div className={firstsCss.requestButtons}>
            <FileButton
              id="capeswap-return-photo"
              labelId="CapeSwapSealed.return.photoAdd"
              busy={upload.busy === 'return-photo'}
              disabled={
                !!upload.busy || !!busy || (check?.photos || []).length >= settings.returnPhotosMax
              }
              accept={PROOF_ACCEPT}
              onFile={file => upload.send(file, 'return-photo')}
            />
          </div>
          <Err code={upload.error} />
          <div className={css.field}>
            <label className={css.label} htmlFor="capeswap-return-note">
              <FormattedMessage id="CapeSwapSealed.return.noteLabel" />
            </label>
            <textarea
              id="capeswap-return-note"
              className={css.input}
              rows={3}
              maxLength={500}
              value={note}
              onChange={e => setNote(e.target.value)}
            />
          </div>
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.return.checkHint" />
          </p>
          <div className={firstsCss.requestButtons}>
            <button
              type="button"
              className={firstsCss.requestSend}
              disabled={!!busy || !videoOk}
              onClick={() =>
                step('refund-after-return-check', {
                  videoUrl: sealedCore.videoLinkOf(videoUrl) || undefined,
                })
              }
            >
              <FormattedMessage id="CapeSwapSealed.return.matchesButton" />
            </button>
            <button
              type="button"
              className={firstsCss.requestCancel}
              disabled={!!busy || !videoOk}
              onClick={() =>
                step('decline-return', {
                  videoUrl: sealedCore.videoLinkOf(videoUrl) || undefined,
                  note,
                })
              }
            >
              <FormattedMessage id="CapeSwapSealed.return.notMatchButton" />
            </button>
          </div>
        </>
      ) : null}

      <Err code={error} />
    </section>
  );
};

// ================ Protection suite 2.2: the buyer's photo of the factory stamp ================ //

const ReturnStamp = ({ evidence, transactionId, onEvidence }) => {
  const upload = useUpload({ transactionId, onDone: onEvidence, antiSwap: !!evidence?.antiSwap });
  return (
    <ReturnStampCard
      stamp={evidence.returnStamp}
      button={
        <FileButton
          id="capeswap-return-stamp"
          labelId="CapeSwapSealed.box.add"
          busy={upload.busy === 'return-stamp'}
          disabled={!!upload.busy}
          accept={PROOF_ACCEPT}
          onFile={file => upload.send(file, 'return-stamp')}
          primary
        />
      }
      error={<Err code={upload.error} />}
    />
  );
};

// ================ Fix 4: the buyer's record, for the seller ================ //

export const BuyerRecordCard = ({ record }) => {
  const intl = useIntl();
  if (!record) {
    return null;
  }
  const rating = record.rating
    ? intl.formatMessage(
        { id: 'CapeSwapSealed.record.rating' },
        { average: intl.formatNumber(record.rating.average), count: record.rating.count }
      )
    : intl.formatMessage({ id: 'CapeSwapSealed.record.noRating' });
  return (
    <ul className={css.list}>
      <li>
        <FormattedMessage
          id="CapeSwapSealed.record.purchases"
          values={{ count: record.completedPurchases }}
        />
      </li>
      <li>{rating}</li>
      <li>
        <FormattedMessage
          id="CapeSwapSealed.record.claimsFiled"
          values={{ count: record.claimsFiled }}
        />
      </li>
      <li>
        <FormattedMessage
          id="CapeSwapSealed.record.claimsLost"
          values={{ count: record.claimsLost }}
        />
      </li>
    </ul>
  );
};

const SellerBuyerRecord = ({ transactionId }) => {
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    let live = true;
    fetchBuyerRecord(transactionId).then(got => {
      if (live) {
        setAnswer(got?.ok ? got : { failed: true });
      }
    });
    return () => {
      live = false;
    };
  }, [transactionId]);
  if (!answer) {
    return null;
  }
  return (
    <section className={firstsCss.weatherPanel}>
      <h3 className={css.title}>
        <FormattedMessage id="CapeSwapSealed.record.sellerTitle" />
      </h3>
      {answer.failed ? (
        <p className={firstsCss.checkoutHint}>
          <FormattedMessage id="CapeSwapSealed.record.failed" />
        </p>
      ) : (
        <>
          <BuyerRecordCard record={answer.record} />
          <p className={firstsCss.checkoutHint}>
            <FormattedMessage id="CapeSwapSealed.record.lostCounts" />
          </p>
        </>
      )}
    </section>
  );
};

// ================ Fix 3: how the claim ended ================ //

const ClaimResultCard = ({ result, isSeller }) => (
  <section className={firstsCss.weatherPanel}>
    <h3 className={css.title}>
      <FormattedMessage id="CapeSwapSealed.result.title" />
    </h3>
    <p className={firstsCss.checkoutHint}>
      <FormattedMessage
        id={`CapeSwapSealed.result.${result}.${isSeller ? 'seller' : 'buyer'}`}
        values={{ shipDays: settings.days.returnShip, checkDays: settings.days.returnCheck }}
      />
    </p>
  </section>
);

// ================ The panel ================ //

/**
 * CapeSwap sealed item protection on the order page.
 *
 * - The seller sees the buyer's record (completed purchases, rating, claims filed and lost).
 * - Sealed items: the seller adds photos of the sealed box before "I've shipped this order"
 *   works; the buyer then sees them. The buyer is reminded of the unboxing video.
 * - Claims: the return steps (label, ship with tracking, the seller's check), each through
 *   CapeSwap's server.
 *
 * Shows nothing while the protection is off, apart from orders already on the claims process.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.transaction the order, with its listing
 * @param {'customer'|'provider'} props.transactionRole
 * @param {Function} props.onTransition (txId, transition, params) => Promise of the action
 * @returns {JSX.Element|null}
 */
const SealedOrderPanel = props => {
  const { transaction, transactionRole, onTransition } = props;
  const dispatch = useDispatch();
  const sealedSettings = useSelector(sealedSettingsOf);
  const antiScam = useSelector(antiScamOf);
  const [evidence, setEvidenceState] = useState(null);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const txId = transaction?.id?.uuid || null;
  const attributes = transaction?.attributes || {};
  const lastTransition = attributes.lastTransition || null;
  const isClaims = isClaimsTx(transaction, sealedSettings);
  const listingPublic = transaction?.listing?.attributes?.publicData;
  const sealed =
    isClaims &&
    (attributes.protectedData?.[settings.keys.sealedAckProtected] === true ||
      sealedCore.isFactorySealed(listingPublic));
  const claimState = claimsCore.claimStateAfter(lastTransition);
  // Anti-swap round 2, gap 1: an open item of $150 or more (packing photos, unboxing video)
  const antiSwapOn = isClaims && sealedSettings.antiSwap === true;
  const itemCents = antiSwapCore.itemCentsOf(transaction);
  const isPickupOrder = attributes.protectedData?.deliveryMethod === 'pickup';
  const needsPacking = antiSwapCore.needsPackingPhotos({
    on: antiSwapOn,
    sealed,
    pickup: isPickupOrder,
    itemCents,
  });
  const valueVideo = antiSwapOn && !sealed && antiSwapCore.isAntiSwapValue(itemCents);
  // Protection suite: a claim that waits for the buyer's photo of the factory stamp, and an
  // order the buyer's bank froze
  const stampWanted = orderCore.returnStampStateOf(attributes.metadata, claimState).open;
  const disputeStage = orderCore.chargebackStage(attributes.metadata);
  const frozen = orderCore.isFrozenByChargeback(attributes.metadata);
  const wantsEvidence =
    mounted &&
    !!txId &&
    isClaims &&
    (sealed || needsPacking || stampWanted || claimsCore.RETURN_STATES.includes(claimState));

  useEffect(() => {
    if (!wantsEvidence) {
      return undefined;
    }
    let live = true;
    fetchClaimsEvidence(txId).then(got => {
      if (live && got?.ok) {
        setEvidenceState(got.evidence);
      }
    });
    return () => {
      live = false;
    };
  }, [wantsEvidence, txId, lastTransition]);

  if (!mounted || !txId || attributes.processName !== 'default-purchase') {
    return null;
  }
  const isSeller = transactionRole === 'provider';
  const isPickup = attributes.protectedData?.deliveryMethod === 'pickup';
  const waitsToShip = PAID_STEPS.includes(lastTransition);
  // A new answer from the server after a photo or a label was saved
  const setEvidence = next => {
    setEvidenceState(next);
    dispatch(reloadOrder(transaction.id));
  };

  const claimResult = claimResultOf(attributes.metadata);
  // Anti-scam layer 2: the cert, edition and serial numbers saved at checkout (the receipt)
  const lockedNumbers = antiScam.lockedNumbers
    ? lockedNumbersStateOf(attributes.metadata?.[antiScamSettings.lockedNumbers.snapshotKey])
    : null;

  const runStep = async (transition, claimsExtras) => {
    const action = await onTransition(transaction.id, transition, { claimsExtras });
    if (action?.error || action?.meta?.requestStatus === 'rejected') {
      return claimsRefusalOf(action.payload) || 'failed';
    }
    return null;
  };

  return (
    <>
      <BankDisputeNote stage={disputeStage} isSeller={isSeller} />
      {claimResult ? <ClaimResultCard result={claimResult} isSeller={isSeller} /> : null}
      {lockedNumbers && !claimsCore.RETURN_STATES.includes(claimState) ? (
        <LockedNumbersCard numbers={lockedNumbers} />
      ) : null}
      {isSeller && sealedSettings.on ? <SellerBuyerRecord transactionId={txId} /> : null}
      {/* Protection suite 3.2: a signature at delivery */}
      {waitsToShip && !frozen ? (
        <DeliveryLockCard transaction={transaction} role={transactionRole} />
      ) : null}
      {sealed && !isSeller && waitsToShip ? (
        <section className={firstsCss.weatherPanel}>
          <p className={firstsCss.headsUpLine}>
            <FormattedMessage id="CapeSwapSealed.order.buyerVideo" />
          </p>
        </section>
      ) : null}
      {valueVideo && !isSeller && (waitsToShip || DELIVERED_STEPS.includes(lastTransition)) ? (
        <section className={firstsCss.weatherPanel}>
          <p className={firstsCss.headsUpLine}>
            <FormattedMessage id="CapeSwapAntiSwap.order.buyerVideo" />
          </p>
        </section>
      ) : null}
      {sealed && !isPickup && evidence ? (
        <BoxPhotosCard
          evidence={evidence}
          isSeller={isSeller}
          waitsToShip={waitsToShip}
          transactionId={txId}
          onEvidence={setEvidence}
        />
      ) : null}
      {needsPacking && evidence ? (
        <PackingPhotosCard
          evidence={evidence}
          isSeller={isSeller}
          waitsToShip={waitsToShip}
          transactionId={txId}
          onEvidence={setEvidence}
        />
      ) : null}
      {evidence && !frozen && !isSeller ? (
        <ReturnStamp evidence={evidence} transactionId={txId} onEvidence={setEvidence} />
      ) : null}
      {evidence && !frozen ? (
        <ReturnCard
          evidence={evidence}
          isSeller={isSeller}
          transactionId={txId}
          onEvidence={setEvidence}
          runStep={runStep}
        />
      ) : null}
    </>
  );
};

/**
 * Are box photos still missing before this seller can mark the order shipped?
 *
 * @param {Object} transaction with its listing
 * @param {Object} sealedSettings
 * @param {Object?} protection { on, numbers } from protectionOf (the factory stamp)
 * @returns {boolean}
 */
export const boxPhotosMissing = (transaction, sealedSettings, protection) => {
  if (!isClaimsTx(transaction, sealedSettings)) {
    return false;
  }
  const attributes = transaction?.attributes || {};
  if (attributes.protectedData?.deliveryMethod === 'pickup') {
    return false;
  }
  const sealed =
    attributes.protectedData?.[settings.keys.sealedAckProtected] === true ||
    sealedCore.isFactorySealed(transaction?.listing?.attributes?.publicData);
  if (!sealed) {
    return false;
  }
  const hasEdition = Number.isFinite(transaction?.listing?.attributes?.publicData?.editionNumber);
  return !sealedCore.boxPhotosStateOf(attributes.metadata?.[settings.keys.boxPhotos], {
    hasEdition,
    lotCode: orderCore.needsLotCode({
      on: protection?.on?.lotCode === true,
      sealed,
      pickup: false,
      itemCents: antiSwapCore.itemCentsOf(transaction),
      minCents: protection?.numbers?.lotCodeMinCents,
    }),
  }).done;
};

/**
 * Anti-swap round 2, gap 1: are packing photos still missing before this seller can mark an
 * open item of $150 or more shipped?
 *
 * @param {Object} transaction with its listing
 * @param {Object} sealedSettings
 * @returns {boolean}
 */
export const packingPhotosMissing = (transaction, sealedSettings) => {
  if (!isClaimsTx(transaction, sealedSettings) || sealedSettings?.antiSwap !== true) {
    return false;
  }
  const attributes = transaction?.attributes || {};
  const sealed =
    attributes.protectedData?.[settings.keys.sealedAckProtected] === true ||
    sealedCore.isFactorySealed(transaction?.listing?.attributes?.publicData);
  const needed = antiSwapCore.needsPackingPhotos({
    on: true,
    sealed,
    pickup: attributes.protectedData?.deliveryMethod === 'pickup',
    itemCents: antiSwapCore.itemCentsOf(transaction),
  });
  return (
    needed &&
    !antiSwapCore.packingPhotosStateOf(attributes.metadata?.[antiSwapSettings.keys.packingPhotos])
      .done
  );
};

/**
 * "I've shipped this order" brings the seller to the packing photos while some are missing.
 */
export const showPackingPhotos = () => {
  const el =
    typeof document !== 'undefined' ? document.getElementById(PACKING_PHOTOS_ELEMENT_ID) : null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  }
};

/**
 * "I've shipped this order" brings the seller to the box photos while some are missing.
 */
export const showBoxPhotos = () => {
  const el =
    typeof document !== 'undefined' ? document.getElementById(BOX_PHOTOS_ELEMENT_ID) : null;
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
  }
};

export default SealedOrderPanel;
