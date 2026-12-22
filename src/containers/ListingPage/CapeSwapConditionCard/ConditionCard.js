import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { BOX, CONTENTS, FLAWS, categoryHasBox } from '../../../util/capeswapCondition';
import {
  GRADES,
  gradeIndexOf,
  gradeName,
  gradeDefinition,
  gradedFactsOf,
  gradedLabelOf,
  certLookupOf,
  isCertVerified,
  isTrustSwitchOn,
} from '../../../util/capeswapGrades';
import { useLaunchBasic } from '../../../util/capeswapLaunchBasics';
import { useProtection } from '../../../util/capeswapProtection';
import { MISSING_PARTS_KEY, cleanMissingParts } from '../../../util/capeswapProtectionCore';
import GradingGuideLink from '../../../components/CapeSwapTrust/GradingGuideLink';

import css from './ConditionCard.module.css';

const clean = (value, allowed) => (allowed.includes(value) ? value : null);

// The keys this card shows. The listing page leaves them out of its other lists, so the
// condition shows once.
export const CONDITION_CARD_KEYS = [
  'condition',
  'box',
  'contents',
  'flaws',
  'conditionNote',
  'gradingCompany',
  'gradeScore',
  'certNumber',
  'grade',
];

const IconCheck = () => (
  <svg
    className={css.certCheck}
    width="14"
    height="14"
    viewBox="0 0 16 16"
    fill="none"
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points="3,8.5 6.5,12 13,4.5" />
  </svg>
);

/**
 * CapeSwap trust rebuild (2-3): the certificate number, the link to the grading company's
 * lookup page, and "Cert verified" when the owner has checked the number by hand.
 *
 * CapeSwap launch basics, Build 2 (certCheckOn): the link says "Check this certificate on
 * [company]'s site", and "Cert verified" never shows: CapeSwap never says a certificate is real.
 */
const CertDetails = props => {
  const { publicData, metadata, certNumber, certCheckOn } = props;
  const intl = useIntl();
  const lookup = certLookupOf(publicData, certCheckOn);
  const verified = !certCheckOn && isCertVerified(publicData, metadata);
  const company = lookup
    ? intl.formatMessage({ id: `HeroDrop.grades.company.${lookup.company}` })
    : null;
  const linkId = certCheckOn
    ? lookup?.needsAccount
      ? 'HeroDrop.launch.cert.checkAccount'
      : 'HeroDrop.launch.cert.check'
    : lookup?.needsAccount
    ? 'HeroDrop.cert.lookupAccount'
    : 'HeroDrop.cert.lookup';
  return (
    <>
      <span className={css.note}>
        <FormattedMessage id="HeroDrop.conditionCard.certNumber" values={{ number: certNumber }} />
      </span>
      {lookup ? (
        <a className={css.certLink} href={lookup.url} target="_blank" rel="noopener noreferrer">
          <FormattedMessage id={linkId} values={{ company }} />
          <span className={css.visuallyHidden}>
            {' '}
            <FormattedMessage id="HeroDrop.cert.newTab" />
          </span>
        </a>
      ) : null}
      {verified ? (
        <span className={css.certVerified}>
          <span className={css.certPill}>
            <IconCheck />
            <FormattedMessage id="HeroDrop.cert.verified" />
          </span>
          <span className={css.certVerifiedHint}>
            <FormattedMessage id="HeroDrop.cert.verifiedHint" />
          </span>
        </span>
      ) : null}
    </>
  );
};

const Row = ({ label, children }) => (
  <div className={css.row}>
    <dt className={css.rowLabel}>{label}</dt>
    <dd className={css.rowValue}>{children}</dd>
  </div>
);

/**
 * CapeSwap trust rebuild (1-2): the condition card under the title on the listing page.
 *
 * "Condition: Very Good", the five grades as a scale (best on the left) with the item's grade
 * marked, the grade's one-line definition and a link to the grading guide. Under it the box,
 * the contents, the flaws (with the seller's own words) and whether the item is professionally
 * graded ("CGC 9.8").
 *
 * Nothing shows for a listing with none of these.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.publicData the listing's public data
 * @param {Array<Object>} props.listingFields config.listing.listingFields
 * @param {Object?} props.metadata the listing's metadata, for "Cert verified" (2-3)
 * @param {string?} props.titleId the heading's id, when the card is on the page twice (Price Check
 *   buy box, Build 5: once for phones, once for the two columns)
 * @returns {JSX.Element|null}
 */
const ConditionCard = props => {
  const {
    publicData = {},
    listingFields,
    metadata,
    titleId = 'capeswapConditionCardTitle',
  } = props;
  const intl = useIntl();
  const grade = gradeIndexOf(publicData.condition) >= 0 ? publicData.condition : null;
  // An item without a box (comics) shows no box answer, even one saved earlier
  const box = categoryHasBox(publicData) ? clean(publicData.box, BOX) : null;
  const contents = clean(publicData.contents, CONTENTS);
  const flaws = clean(publicData.flaws, FLAWS);
  const note = typeof publicData.conditionNote === 'string' ? publicData.conditionNote.trim() : '';
  const graded = gradedFactsOf(publicData);
  const gradedLabel = gradedLabelOf(publicData, intl, listingFields);
  const certCheckOn = useLaunchBasic('certCheck');
  // CapeSwap protection suite: the certificate's lookup link always shows, and what is missing
  const certPhotoOn = useProtection().on.certPhoto;
  const missingParts =
    contents === 'missing' ? cleanMissingParts(publicData[MISSING_PARTS_KEY]) : '';

  if (!grade && !box && !contents && !flaws && !note && !graded) {
    return null;
  }

  const name = grade ? gradeName(intl, grade) : null;
  return (
    <section className={css.root} aria-labelledby={titleId}>
      <h2 id={titleId} className={css.title}>
        {name ? (
          <FormattedMessage id="HeroDrop.conditionCard.titleWithGrade" values={{ grade: name }} />
        ) : (
          <FormattedMessage id="HeroDrop.conditionCard.title" />
        )}
      </h2>

      <ol
        className={css.scale}
        aria-label={intl.formatMessage({ id: 'HeroDrop.conditionCard.scaleLabel' })}
      >
        {GRADES.map(g => (
          <li
            key={g}
            className={classNames(css.step, { [css.stepOn]: g === grade })}
            aria-current={g === grade ? 'true' : undefined}
          >
            {gradeName(intl, g)}
          </li>
        ))}
      </ol>

      <p className={css.definition}>
        {grade ? <>{gradeDefinition(intl, grade)} </> : null}
        <GradingGuideLink className={css.guideLink} categoryId={publicData.categoryLevel1} />
      </p>

      <dl className={css.rows}>
        {box ? (
          <Row label={<FormattedMessage id="HeroDrop.conditionCard.box" />}>
            <FormattedMessage id={`HeroDrop.condition.box.${box}`} />
          </Row>
        ) : null}
        {contents ? (
          <Row label={<FormattedMessage id="HeroDrop.conditionCard.contents" />}>
            <FormattedMessage id={`HeroDrop.condition.contents.${contents}`} />
            {missingParts ? (
              <span className={css.note}>
                <FormattedMessage
                  id="HeroDrop.conditionCard.missingParts"
                  values={{ parts: missingParts }}
                />
              </span>
            ) : null}
          </Row>
        ) : null}
        {flaws || note ? (
          <Row
            label={
              <FormattedMessage
                id={flaws ? 'HeroDrop.conditionCard.flaws' : 'HeroDrop.conditionCard.note'}
              />
            }
          >
            {flaws ? (
              <span className={css.flawsLabel}>
                <FormattedMessage id={`HeroDrop.condition.flaws.${flaws}`} />
              </span>
            ) : null}
            {note ? <span className={css.note}>{note}</span> : null}
          </Row>
        ) : null}
        <Row label={<FormattedMessage id="HeroDrop.conditionCard.graded" />}>
          {graded ? (
            <>
              <span className={css.flawsLabel}>{gradedLabel}</span>
              {graded.certNumber &&
              (certCheckOn || certPhotoOn || isTrustSwitchOn('certDetails')) ? (
                <CertDetails
                  publicData={publicData}
                  metadata={metadata}
                  certNumber={graded.certNumber}
                  certCheckOn={certCheckOn}
                />
              ) : graded.certNumber ? (
                <span className={css.note}>
                  <FormattedMessage
                    id="HeroDrop.conditionCard.certNumber"
                    values={{ number: graded.certNumber }}
                  />
                </span>
              ) : null}
            </>
          ) : (
            <FormattedMessage id="HeroDrop.conditionCard.notGraded" />
          )}
        </Row>
      </dl>
    </section>
  );
};

export default ConditionCard;
