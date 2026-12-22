import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useRouteConfiguration } from '../../context/routeConfigurationContext';
import { getPolicyLinkProps } from '../../util/heroDropPolicy';
import { SELL_FORM_ROUTE } from '../../util/capeswapSellLink';
import configHeroDrop from '../../config/configHeroDrop';

import { NamedLink, PolicyPageLink, SellLink } from '../../components';

import HelpIcon from './HelpIcons';
import { splitLinks, topicAnchor } from './CustomerServicePage.helpers';

import css from './CustomerServicePage.module.css';

/**
 * One link inside an answer. Where it goes is written in configHeroDropHelp.js:
 * - "#reset-password" opens another question on this page
 * - "email" writes an email to HeroDrop's support address
 * - any other word is one of the links listed under "links" in that file
 * A link that cannot be made (the page does not exist, or the policy links are off) shows its
 * words as plain text, so it never points at nothing.
 */
const AnswerLink = props => {
  const { text, target, links, onJump } = props;
  const routeConfiguration = useRouteConfiguration();
  const routeExists = name =>
    Array.isArray(routeConfiguration) && routeConfiguration.some(route => route.name === name);

  if (target.startsWith('#')) {
    const id = target.slice(1);
    return (
      <NamedLink
        name="CustomerServicePage"
        to={{ hash: target }}
        className={css.answerLink}
        onClick={e => onJump(e, id)}
      >
        {text}
      </NamedLink>
    );
  }

  if (target === 'email') {
    return (
      <a className={css.answerLink} href={`mailto:${configHeroDrop.supportEmail}`}>
        {text}
      </a>
    );
  }

  const link = links?.[target];
  if (link?.policy) {
    const linkProps = getPolicyLinkProps(link.policy);
    return linkProps && routeExists(linkProps.name) ? (
      <PolicyPageLink page={link.policy} className={css.answerLink}>
        {text}
      </PolicyPageLink>
    ) : (
      <>{text}</>
    );
  }
  // "Sell" follows the site's sell link rule: a signed-out visitor goes to the public Sell page
  if (link?.page === SELL_FORM_ROUTE && routeExists(link.page)) {
    return <SellLink className={css.answerLink}>{text}</SellLink>;
  }
  if (link?.page && routeExists(link.page)) {
    return (
      <NamedLink name={link.page} params={link.params} className={css.answerLink}>
        {text}
      </NamedLink>
    );
  }
  return <>{text}</>;
};

// One line of an answer, with its links
const AnswerLine = ({ line, links, onJump }) =>
  splitLinks(line).map((part, i) =>
    part.target ? (
      <AnswerLink key={i} text={part.text} target={part.target} links={links} onJump={onJump} />
    ) : (
      <React.Fragment key={i}>{part.text}</React.Fragment>
    )
  );

/**
 * One question that opens and closes. The answer is a list of lines: a line of text is a
 * paragraph, and a list of lines is a bulleted list.
 */
const HelpQuestion = props => {
  const { question, isOpen, onToggle, links, onJump } = props;
  const { id, answer } = question;
  return (
    <li id={id} className={css.question}>
      <h4 className={css.questionHeading}>
        <button
          type="button"
          id={`${id}-button`}
          className={css.questionButton}
          aria-expanded={isOpen}
          aria-controls={`${id}-answer`}
          onClick={() => onToggle(id)}
        >
          <span className={css.questionText}>{question.question}</span>
          <HelpIcon
            name="open"
            size={20}
            className={classNames(css.openIcon, { [css.openIconTurned]: isOpen })}
          />
        </button>
      </h4>
      <div id={`${id}-answer`} className={css.answer} hidden={!isOpen}>
        {[answer].flat().map((line, i) =>
          Array.isArray(line) ? (
            <ul key={i} className={css.answerList}>
              {line.map((item, j) => (
                <li key={j}>
                  <AnswerLine line={item} links={links} onJump={onJump} />
                </li>
              ))}
            </ul>
          ) : (
            <p key={i} className={css.answerText}>
              <AnswerLine line={line} links={links} onJump={onJump} />
            </p>
          )
        )}
      </div>
    </li>
  );
};

/**
 * HeroDrop: section 6 of the Customer Service page, "Help topics". Every topic has its
 * questions, and the topics about fees, shipping and returns end with a link to the full rules.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.topics the topics from configHeroDropHelp.js
 * @param {Object} props.links the named links from configHeroDropHelp.js
 * @param {Array<string>} props.openIds the questions that are open
 * @param {Function} props.onToggle opens or closes a question: (id) => void
 * @param {Function} props.onJump follows a link to another question: (event, id) => void
 * @returns {JSX.Element}
 */
const HelpTopics = props => {
  const { topics, links, openIds, onToggle, onJump } = props;
  return (
    <div className={css.topicList}>
      {topics.map(topic => {
        const anchor = topicAnchor(topic.id);
        return (
          <section
            key={topic.id}
            id={anchor}
            className={css.topic}
            aria-labelledby={`${anchor}-title`}
          >
            <h3 id={`${anchor}-title`} className={css.topicTitle} tabIndex={-1}>
              <span className={classNames(css.topicIcon, css[`tint_${topic.id}`])}>
                <HelpIcon name={topic.id} size={20} />
              </span>
              <FormattedMessage id={`HeroDrop.customerService.topic.${topic.id}`} />
            </h3>
            <ul className={css.questions}>
              {topic.questions.map(q => (
                <HelpQuestion
                  key={q.id}
                  question={q}
                  isOpen={openIds.includes(q.id)}
                  onToggle={onToggle}
                  links={links}
                  onJump={onJump}
                />
              ))}
            </ul>
            {topic.rules ? (
              <PolicyPageLink page={topic.rules} className={css.rulesLink}>
                <FormattedMessage id={`HeroDrop.customerService.rules.${topic.rules}`} />
                <HelpIcon name="arrow" size={16} />
              </PolicyPageLink>
            ) : null}
          </section>
        );
      })}
    </div>
  );
};

export default HelpTopics;
