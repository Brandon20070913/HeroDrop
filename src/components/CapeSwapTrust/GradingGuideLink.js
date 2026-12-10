import React from 'react';
import classNames from 'classnames';

import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { FormattedMessage } from '../../util/reactIntl';
import { pathByRouteName } from '../../util/routes';
import { gradingGuideTabOf, isTrustSwitchOn } from '../../util/capeswapGrades';
import NamedLink from '../NamedLink/NamedLink';

import css from './GradingGuideLink.module.css';

/**
 * CapeSwap trust rebuild (2-2): "See the grading guide", opening the guide on the listing's
 * own category. Nothing shows while the grading guide is switched off.
 *
 * In the sell form the guide opens in a new tab, so nothing typed in the form is lost.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.categoryId the listing's top category (publicData.categoryLevel1)
 * @param {boolean?} props.newTab open in a new tab
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
const GradingGuideLink = props => {
  const { categoryId, newTab = false, className } = props;
  const routeConfiguration = useRouteConfiguration();
  if (!isTrustSwitchOn('gradingGuide')) {
    return null;
  }
  const tab = gradingGuideTabOf(categoryId);
  const search = tab ? `?category=${tab}` : '';
  const classes = classNames(css.link, className);
  const text = <FormattedMessage id="HeroDrop.gradingGuide.link" />;

  // A new tab needs a plain link: NamedLink doesn't pass "target" on
  return newTab ? (
    <a
      className={classes}
      href={`${pathByRouteName('GradingGuidePage', routeConfiguration)}${search}`}
      target="_blank"
      rel="noopener noreferrer"
    >
      {text}
      <span className={css.hidden}>
        {' '}
        <FormattedMessage id="HeroDrop.gradingGuide.linkNewTab" />
      </span>
    </a>
  ) : (
    <NamedLink name="GradingGuidePage" to={search ? { search } : {}} className={classes}>
      {text}
    </NamedLink>
  );
};

export default GradingGuideLink;
