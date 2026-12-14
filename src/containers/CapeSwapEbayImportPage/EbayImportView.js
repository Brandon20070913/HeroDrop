import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { createSlug, LISTING_PAGE_PARAM_TYPE_DRAFT } from '../../util/urlHelpers';
import { NamedLink } from '../../components';

import css from './CapeSwapEbayImportPage.module.css';

const { Money } = sdkTypes;

const ACCEPT = '.csv,text/csv,text/plain,application/vnd.ms-excel';
// already-imported: user friction #41, the item is on CapeSwap from an earlier import
const SKIP_REASONS = [
  'not-allowed',
  'unclear',
  'no-title',
  'not-mapped',
  'save-failed',
  'already-imported',
];

// { amount: 34.99, currency: 'USD' } => "$34.99"
const formatPrice = (intl, price) => {
  if (!price || !Number.isFinite(price.amount) || !price.currency) {
    return null;
  }
  try {
    return formatMoneyShort(intl, new Money(Math.round(price.amount * 100), price.currency));
  } catch (e) {
    return null;
  }
};

const Spinner = () => <span className={css.spinner} aria-hidden="true" />;

/**
 * "Where to get the file": three numbered steps, in plain words (no logos or screenshots).
 */
const Steps = () => (
  <section className={css.stepsBox}>
    <h2 className={css.boxTitle}>
      <FormattedMessage id="HeroDrop.ai.import.stepsTitle" />
    </h2>
    <ol className={css.steps}>
      {[1, 2, 3].map(n => (
        <li key={n} className={css.step}>
          <span className={css.stepNumber} aria-hidden="true">
            {n}
          </span>
          <span>
            <FormattedMessage id={`HeroDrop.ai.import.step${n}`} />
          </span>
        </li>
      ))}
    </ol>
  </section>
);

/**
 * What happens to the file, and the limits.
 */
const PrivacyNote = () => (
  <section className={css.privacy}>
    <h2 className={css.boxTitle}>
      <FormattedMessage id="HeroDrop.ai.import.privacyTitle" />
    </h2>
    <ul className={css.list}>
      {[1, 2, 3, 4, 5].map(n => (
        <li key={n}>
          <FormattedMessage id={`HeroDrop.ai.import.privacy${n}`} />
        </li>
      ))}
    </ul>
    <p className={css.limits}>
      <FormattedMessage id="HeroDrop.ai.import.limits" />
    </p>
  </section>
);

const ErrorBox = ({ messageId, values, children }) => (
  <div className={css.errorBox} role="alert">
    <p className={css.errorText}>
      <FormattedMessage id={messageId} values={values} />
    </p>
    {children}
  </div>
);

/**
 * "Please don't mention CapeSwap in your eBay listings or eBay messages."
 */
const NoMentionNote = () => (
  <p className={css.noMentionNote}>
    <FormattedMessage id="HeroDrop.ai.import.noMention" />
  </p>
);

/**
 * The seller's promise, ticked before any drafts are made: their own photos and words, and
 * they'll end or update the eBay listing when the item sells on CapeSwap.
 */
const ConfirmBox = props => {
  const { confirmed, onConfirm } = props;
  return (
    <div className={css.confirm}>
      <input
        id="capeswap-import-confirm"
        className={css.confirmInput}
        type="checkbox"
        checked={confirmed}
        onChange={e => onConfirm(e.target.checked)}
      />
      <label htmlFor="capeswap-import-confirm" className={css.confirmLabel}>
        <span className={css.confirmTick} aria-hidden="true">
          <svg width="12" height="10" viewBox="0 0 12 10" focusable="false">
            <path
              d="M1.5 5.2 4.4 8 10.5 1.8"
              fill="none"
              stroke="#fff"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className={css.confirmText}>
          <FormattedMessage id="HeroDrop.ai.import.confirm" />
        </span>
      </label>
    </div>
  );
};

/**
 * The upload box, the promise to tick and the "Make drafts" button. The button works only
 * once a file is chosen and the box is ticked.
 */
const Upload = props => {
  const { file, confirmed, pickError, readError, onPickFile, onConfirm, onStart } = props;
  const canStart = !!file && confirmed;
  return (
    <section className={css.uploadCard}>
      <div className={css.dropBox}>
        <input
          id="capeswap-ebay-file"
          className={css.fileInput}
          type="file"
          accept={ACCEPT}
          onChange={e => {
            const picked = e.target.files && e.target.files[0];
            e.target.value = '';
            if (picked) {
              onPickFile(picked);
            }
          }}
        />
        <label htmlFor="capeswap-ebay-file" className={css.dropLabel}>
          {file ? (
            <>
              <span className={css.fileIcon} aria-hidden="true">
                CSV
              </span>
              <span className={css.fileName}>{file.name}</span>
              <span className={css.dropHint}>
                <FormattedMessage id="HeroDrop.ai.import.changeFile" />
              </span>
            </>
          ) : (
            <>
              <span className={css.plus} aria-hidden="true">
                +
              </span>
              <span className={css.dropText}>
                <FormattedMessage id="HeroDrop.ai.import.chooseFile" />
              </span>
              <span className={css.dropHint}>
                <FormattedMessage id="HeroDrop.ai.import.chooseHint" />
              </span>
            </>
          )}
        </label>
      </div>

      {pickError ? (
        <p className={css.pickError} role="alert">
          <FormattedMessage id={pickError} />
        </p>
      ) : null}
      {readError ? <ErrorBox messageId={readError} /> : null}

      <ConfirmBox confirmed={confirmed} onConfirm={onConfirm} />
      <NoMentionNote />

      <button
        type="button"
        className={css.startButton}
        disabled={!canStart}
        onClick={() => {
          if (canStart) {
            onStart();
          }
        }}
      >
        <FormattedMessage id="HeroDrop.ai.import.start" />
      </button>
      {file && !confirmed ? (
        <p className={css.confirmHint}>
          <FormattedMessage id="HeroDrop.ai.import.confirmHint" />
        </p>
      ) : null}
      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.ai.import.footnote" />
      </p>
    </section>
  );
};

/**
 * "Making drafts: 20 of 57 listings", with a bar.
 */
const Progress = props => {
  const { phase, progress } = props;
  const { done = 0, total = 0 } = progress || {};
  const percent = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <section className={css.uploadCard} aria-live="polite">
      <p className={css.working}>
        <Spinner />
        {phase === 'reading' ? (
          <FormattedMessage id="HeroDrop.ai.import.reading" />
        ) : (
          <FormattedMessage id="HeroDrop.ai.import.working" values={{ done, total }} />
        )}
      </p>
      <div className={css.bar} aria-hidden="true">
        <span className={css.barFill} style={{ width: `${percent}%` }} />
      </div>
      <p className={css.footnote}>
        <FormattedMessage id="HeroDrop.ai.import.keepOpen" />
      </p>
    </section>
  );
};

/**
 * One draft: title, price note, what it still needs, and "Open draft".
 */
const DraftRow = props => {
  const { draft, fieldLabels } = props;
  const intl = useIntl();
  const { id, title, price, ebayPrice, ebayQuantity, toFix = [] } = draft;
  // A draft's own price (Money), or the price the server gave for a draft made just now
  const priceText =
    price instanceof Money ? formatMoneyShort(intl, price) : formatPrice(intl, price);
  const ebayPriceText = formatPrice(intl, ebayPrice);

  const fixLabel = item => {
    if (item.startsWith('field:')) {
      const key = item.slice('field:'.length);
      const label = fieldLabels[key] || key;
      // "Condition" => "condition" in the sentence; a name like "LEGO set number" stays as is
      const inSentence = /^[A-Z][a-z]/.test(label)
        ? `${label[0].toLowerCase()}${label.slice(1)}`
        : label;
      return intl.formatMessage({ id: 'HeroDrop.ai.import.fix.field' }, { label: inSentence });
    }
    return intl.formatMessage({ id: `HeroDrop.ai.import.fix.${item}` });
  };

  return (
    <li className={css.draftRow}>
      <div className={css.draftText}>
        <p className={css.draftTitle}>{title}</p>
        <p className={css.draftMeta}>
          {priceText ? (
            <FormattedMessage id="HeroDrop.ai.import.price" values={{ price: priceText }} />
          ) : ebayPriceText ? (
            <FormattedMessage
              id="HeroDrop.ai.import.otherCurrency"
              values={{ price: ebayPriceText }}
            />
          ) : (
            <FormattedMessage id="HeroDrop.ai.import.noPrice" />
          )}
          {ebayQuantity ? (
            <>
              <span className={css.dot} aria-hidden="true">
                ·
              </span>
              <FormattedMessage id="HeroDrop.ai.import.quantity" values={{ count: ebayQuantity }} />
            </>
          ) : null}
        </p>
        {toFix.length > 0 ? (
          <ul
            className={css.fixList}
            aria-label={intl.formatMessage({ id: 'HeroDrop.ai.import.toFixLabel' })}
          >
            {toFix.map(item => (
              <li key={item} className={css.fixChip}>
                {fixLabel(item)}
              </li>
            ))}
          </ul>
        ) : (
          <p className={css.readyText}>
            <FormattedMessage id="HeroDrop.ai.import.ready" />
          </p>
        )}
      </div>
      <NamedLink
        className={css.openButton}
        name="EditListingPage"
        params={{
          slug: createSlug(title || 'draft'),
          id,
          type: LISTING_PAGE_PARAM_TYPE_DRAFT,
          tab: 'details',
        }}
      >
        <FormattedMessage id="HeroDrop.ai.import.open" />
        <span className={css.srOnly}>: {title}</span>
      </NamedLink>
    </li>
  );
};

/**
 * Every imported draft that is still a draft.
 */
export const DraftList = props => {
  const { drafts, moreDrafts, fieldLabels = {} } = props;
  if (!drafts || drafts.length === 0) {
    return null;
  }
  return (
    <section className={css.drafts}>
      <div className={css.draftsHeading}>
        <h2 className={css.sectionTitle}>
          <FormattedMessage id="HeroDrop.ai.import.draftsTitle" />
        </h2>
        <span className={css.count}>
          <FormattedMessage id="HeroDrop.ai.import.draftsCount" values={{ count: drafts.length }} />
        </span>
      </div>
      <p className={css.sectionIntro}>
        <FormattedMessage id="HeroDrop.ai.import.draftsIntro" />
      </p>
      <ul className={css.draftBox}>
        {drafts.map(draft => (
          <DraftRow key={draft.id} draft={draft} fieldLabels={fieldLabels} />
        ))}
      </ul>
      <p className={css.draftsFooter}>
        {moreDrafts ? (
          <span className={css.moreText}>
            <FormattedMessage id="HeroDrop.ai.import.moreDrafts" />{' '}
          </span>
        ) : null}
        <NamedLink name="ManageListingsPage" className={css.textLink}>
          <FormattedMessage id="HeroDrop.ai.import.seeAll" />
        </NamedLink>
      </p>
    </section>
  );
};

/**
 * After a file: how many drafts were made, and the listings that were skipped with the reason.
 */
const Result = props => {
  const { result, readInfo, stopped, onRetry, onReset } = props;
  const { created = 0, skipped = [] } = result || {};
  return (
    <section className={css.result} aria-live="polite">
      {stopped ? (
        <ErrorBox
          messageId={stopped.messageId}
          values={{ done: stopped.done, total: stopped.total }}
        >
          <p className={css.errorText}>
            <FormattedMessage
              id="HeroDrop.ai.import.stopped"
              values={{ done: stopped.done, total: stopped.total }}
            />
          </p>
          {stopped.canRetry ? (
            <button type="button" className={css.secondaryButton} onClick={onRetry}>
              <FormattedMessage id="HeroDrop.ai.import.tryAgain" />
            </button>
          ) : null}
        </ErrorBox>
      ) : (
        <p className={css.done}>
          <span className={css.doneTick} aria-hidden="true">
            ✓
          </span>
          <span>
            <FormattedMessage id="HeroDrop.ai.import.doneTitle" values={{ count: created }} />
            {skipped.length > 0 ? (
              <>
                {' '}
                <FormattedMessage
                  id="HeroDrop.ai.import.doneSkipped"
                  values={{ count: skipped.length }}
                />
              </>
            ) : null}
          </span>
        </p>
      )}

      {readInfo && readInfo.truncated ? (
        <p className={css.notice}>
          <FormattedMessage
            id="HeroDrop.ai.import.truncated"
            values={{ total: readInfo.rowsInFile, read: readInfo.rows }}
          />
        </p>
      ) : null}

      {stopped ? null : <NoMentionNote />}

      {skipped.length > 0 ? (
        <div className={css.skipped}>
          <h2 className={css.sectionTitle}>
            <FormattedMessage id="HeroDrop.ai.import.skippedTitle" />
          </h2>
          <ul className={css.skippedList}>
            {skipped.map(item => (
              <li key={item.row} className={css.skippedRow}>
                <span className={css.skippedTitle}>{item.title}</span>
                <span className={css.skippedReason}>
                  <FormattedMessage
                    id={`HeroDrop.ai.import.skip.${
                      SKIP_REASONS.includes(item.reason) ? item.reason : 'not-mapped'
                    }`}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {!stopped || !stopped.canRetry ? (
        <button type="button" className={css.secondaryButton} onClick={onReset}>
          <FormattedMessage id="HeroDrop.ai.import.another" />
        </button>
      ) : null}
    </section>
  );
};

/**
 * Import your listings: everything under the page title. Only shows what it is given, so the
 * style guide can show each step.
 *
 * @param {Object} props
 * @param {'loading'|'off'|'pick'|'reading'|'working'|'done'} props.phase
 * @param {Object?} props.file the chosen file ({ name })
 * @param {boolean} props.confirmed the seller ticked "These are my own photos and words..."
 * @param {string?} props.pickError translation id: a file that can't be used
 * @param {string?} props.readError translation id: the server refused the file
 * @param {Object?} props.progress { done, total } listings
 * @param {Object?} props.readInfo { rows, rowsInFile, truncated }
 * @param {Object?} props.result { created: number, skipped: [{ row, title, reason }] }
 * @param {Object?} props.stopped { messageId, done, total, canRetry } when a group failed
 * @param {Array?} props.drafts [{ id, title, price, ebayPrice, ebayQuantity, toFix }]
 * @param {boolean} props.moreDrafts there are more drafts than shown
 * @param {Object} props.fieldLabels item detail key => its label in Console
 * @param {ReactNode?} props.photoArea Add all your photos at once, shown above the drafts
 */
const EbayImportView = props => {
  const {
    phase,
    file,
    confirmed = false,
    pickError,
    readError,
    progress,
    readInfo,
    result,
    stopped,
    drafts,
    moreDrafts,
    fieldLabels,
    photoArea,
    onPickFile,
    onConfirm = () => {},
    onStart,
    onRetry,
    onReset,
  } = props;

  if (phase === 'off') {
    return (
      <div className={css.notice}>
        <p className={css.noticeText}>
          <FormattedMessage id="HeroDrop.ai.import.off" />
        </p>
        <NamedLink name="NewListingPage" className={css.textLink}>
          <FormattedMessage id="HeroDrop.ai.import.listByHand" />
        </NamedLink>
      </div>
    );
  }

  const busy = phase === 'reading' || phase === 'working';
  return (
    <>
      {phase === 'loading' ? null : (
        <div className={css.grid}>
          {phase === 'pick' ? (
            <div className={css.stepsArea}>
              <Steps />
            </div>
          ) : null}
          <div className={css.actionArea}>
            {phase === 'pick' ? (
              <Upload
                file={file}
                confirmed={confirmed}
                pickError={pickError}
                readError={readError}
                onPickFile={onPickFile}
                onConfirm={onConfirm}
                onStart={onStart}
              />
            ) : busy ? (
              <Progress phase={phase} progress={progress} />
            ) : (
              <Result
                result={result}
                readInfo={readInfo}
                stopped={stopped}
                onRetry={onRetry}
                onReset={onReset}
              />
            )}
          </div>
          <div className={css.privacyArea}>
            <PrivacyNote />
          </div>
        </div>
      )}
      {busy || phase === 'loading' ? null : photoArea}
      <DraftList drafts={drafts} moreDrafts={moreDrafts} fieldLabels={fieldLabels} />
    </>
  );
};

export default EbayImportView;
