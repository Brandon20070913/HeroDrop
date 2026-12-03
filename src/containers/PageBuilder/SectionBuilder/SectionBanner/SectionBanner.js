import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../../util/reactIntl';

import { pickFieldOptions } from '../../PageBuilder.helpers';
import Field, { hasDataInFields } from '../../Field';

import css from './SectionBanner.module.css';

const BUTTON_LINK_TYPES = ['internalButtonLink', 'externalButtonLink'];

/**
 * HeroDrop: the red banner. The section whose ID in Console is "grand-opening" is shown as
 * a red panel with the tilted yellow sticker, the section title, the section description and
 * the section button as a yellow pill. All of its words come from Console.
 * The owner shows or hides the banner by adding or removing that section in Console.
 *
 * The section's background and text color from Console are not used here.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.sectionId id of the section
 * @param {Object?} props.title
 * @param {Object?} props.description
 * @param {Object?} props.callToAction
 * @param {Object} props.options extra options for the section component (e.g. custom fieldComponents)
 * @returns {JSX.Element|null} the banner, or nothing when the section has no title and no description
 */
const SectionBanner = props => {
  const { sectionId, rootClassName, title, description, callToAction, options } = props;

  const fieldOptions = pickFieldOptions(options);
  const hasText = hasDataInFields([title, description], fieldOptions);
  // A banner has room for a link button, not for the search form
  const hasButton =
    BUTTON_LINK_TYPES.includes(callToAction?.fieldType) &&
    hasDataInFields([callToAction], fieldOptions);

  if (!hasText) {
    return null;
  }

  return (
    <section id={sectionId} className={classNames(rootClassName || css.root)}>
      <div className={css.content}>
        <div className={css.banner}>
          <div className={css.text}>
            <span className={css.sticker}>
              <FormattedMessage id="HeroDrop.announcement.label" />
            </span>
            <Field data={title} className={css.title} options={fieldOptions} />
            <Field data={description} className={css.description} options={fieldOptions} />
          </div>
          {hasButton ? (
            <Field data={callToAction} className={css.button} options={fieldOptions} />
          ) : null}
        </div>
      </div>
    </section>
  );
};

export default SectionBanner;
