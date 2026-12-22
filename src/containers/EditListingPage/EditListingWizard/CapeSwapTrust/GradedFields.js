import React from 'react';
import { useField, useFormState } from 'react-final-form';

import configCapeSwapTrust from '../../../../config/configCapeSwapTrust';
import configLaunchBasics from '../../../../config/configLaunchBasics';
import { useIntl, FormattedMessage } from '../../../../util/reactIntl';
import { cleanGradeScore } from '../../../../util/capeswapGradesCore';
import { gradingCompanyName } from '../../../../util/capeswapGrades';
import { useLaunchBasic } from '../../../../util/capeswapLaunchBasics';

import { FieldRadioButton, FieldSelect, FieldTextInput } from '../../../../components';
import { aiLabel } from '../CapeSwapAi/AiSuggestionMark';

import css from './CapeSwapTrustSell.module.css';

const {
  gradingCompanies,
  otherGradingCompany,
  gradeScoreMaxLength,
  certNumberMaxLength,
} = configCapeSwapTrust;

/**
 * CapeSwap trust rebuild (4-1): "4. Professionally graded?" at the top of the price step.
 *
 * No or Yes. Yes asks for the grading company and the score (both needed) and the certificate
 * number. CapeSwap launch basics, Build 2: Beckett and SGC join the companies
 * (configLaunchBasics.js certCheck.companies) and the certificate number is needed too.
 * The form values are capeswapGraded ('yes' | 'no'), capeswapGradingCompany,
 * capeswapGradeScore and capeswapCertNumber; gradedUpdateFromValues (util/capeswapGrades.js)
 * turns them into public data.
 *
 * @component
 * @param {Object} props
 * @param {string} props.formId
 * @param {Object?} props.aiNotes the answers the AI read, for their "AI suggestion" mark (RR-12)
 * @returns {JSX.Element}
 */
const GradedFields = props => {
  const { formId, aiNotes } = props;
  const intl = useIntl();
  const graded = useField('capeswapGraded', { subscription: { value: true } }).input.value;
  const isGraded = graded === 'yes';
  const { values } = useFormState({ subscription: { values: true } });
  const labelFor = aiLabel(aiNotes, values);
  const certCheckOn = useLaunchBasic('certCheck');
  const companies = certCheckOn ? configLaunchBasics.certCheck.companies : gradingCompanies;

  const companyName = company =>
    company === otherGradingCompany
      ? intl.formatMessage({ id: 'HeroDrop.sellForm.graded.otherCompany' })
      : gradingCompanyName(intl, company) || company;

  const requiredWhenGraded = messageId => (value, allValues) =>
    allValues?.capeswapGraded === 'yes' && !`${value || ''}`.trim()
      ? intl.formatMessage({ id: messageId })
      : undefined;
  const scoreCheck = (value, allValues) => {
    if (allValues?.capeswapGraded !== 'yes') {
      return undefined;
    }
    if (!`${value || ''}`.trim()) {
      return intl.formatMessage({ id: 'HeroDrop.sellForm.graded.scoreRequired' });
    }
    return cleanGradeScore(value)
      ? undefined
      : intl.formatMessage({ id: 'HeroDrop.sellForm.graded.scoreInvalid' });
  };

  return (
    <fieldset className={css.section}>
      <legend className={css.sectionTitle}>
        <FormattedMessage id="HeroDrop.sellForm.graded.title" />
      </legend>
      <p className={css.hint}>
        <FormattedMessage id="HeroDrop.sellForm.graded.hint" />
      </p>
      <div className={css.radioRow}>
        <FieldRadioButton
          id={`${formId}.gradedNo`}
          name="capeswapGraded"
          value="no"
          label={intl.formatMessage({ id: 'HeroDrop.sellForm.graded.no' })}
        />
        <FieldRadioButton
          id={`${formId}.gradedYes`}
          name="capeswapGraded"
          value="yes"
          label={intl.formatMessage({ id: 'HeroDrop.sellForm.graded.yes' })}
        />
      </div>

      {isGraded ? (
        <div className={css.gradedFields}>
          <FieldSelect
            id={`${formId}.gradingCompany`}
            name="capeswapGradingCompany"
            className={css.gradedInput}
            label={labelFor(
              intl.formatMessage({ id: 'HeroDrop.sellForm.graded.companyLabel' }),
              'capeswapGradingCompany'
            )}
            validate={requiredWhenGraded('HeroDrop.sellForm.graded.companyRequired')}
          >
            <option value="">{intl.formatMessage({ id: 'HeroDrop.sellForm.choose' })}</option>
            {companies.map(company => (
              <option key={company} value={company}>
                {companyName(company)}
              </option>
            ))}
          </FieldSelect>
          <FieldTextInput
            id={`${formId}.gradeScore`}
            name="capeswapGradeScore"
            type="text"
            className={css.gradedInput}
            label={labelFor(
              intl.formatMessage({ id: 'HeroDrop.sellForm.graded.scoreLabel' }),
              'capeswapGradeScore'
            )}
            placeholder={intl.formatMessage({ id: 'HeroDrop.sellForm.graded.scorePlaceholder' })}
            maxLength={gradeScoreMaxLength}
            autoComplete="off"
            validate={scoreCheck}
          />
          <FieldTextInput
            id={`${formId}.certNumber`}
            name="capeswapCertNumber"
            type="text"
            className={css.gradedInput}
            label={labelFor(
              intl.formatMessage({ id: 'HeroDrop.sellForm.graded.certLabel' }),
              'capeswapCertNumber'
            )}
            placeholder={intl.formatMessage({ id: 'HeroDrop.sellForm.graded.certPlaceholder' })}
            maxLength={certNumberMaxLength}
            autoComplete="off"
            validate={
              certCheckOn ? requiredWhenGraded('HeroDrop.sellForm.graded.certRequired') : undefined
            }
          />
        </div>
      ) : null}
    </fieldset>
  );
};

/**
 * "5. Price": the title over the price box, under the graded question.
 */
export const PriceTitle = () => (
  <h2 className={css.priceTitle}>
    <FormattedMessage id="HeroDrop.sellForm.priceTitle" />
  </h2>
);

export default GradedFields;
