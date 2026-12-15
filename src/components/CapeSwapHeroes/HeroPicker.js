import React from 'react';
import classNames from 'classnames';

import configHeroes from '../../config/configHeroes';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { MAX_HERO_PICKS, heroCount, toggleHero } from '../../util/capeswapHeroes';

import css from './CapeSwapHeroes.module.css';

const Chip = ({ picked, disabled, onClick, children }) => (
  <button
    type="button"
    className={classNames(css.chip, { [css.chipPicked]: picked })}
    aria-pressed={picked}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
);

/**
 * CapeSwap Pick your heroes (22 features, 24): tap favorite universes and characters. The
 * list is config/configHeroes.js, in plain text: no logos, no pictures. While every universe's
 * character list is empty (no hero names on the site), the Characters part is left out.
 *
 * @component
 * @param {Object} props
 * @param {{ universes: Array<string>, characters: Array<string> }} props.value the picks
 * @param {Function} props.onChange (picks) => void
 * @param {boolean?} props.disabled while saving
 * @param {string} props.idPrefix two pickers never share ids
 * @returns {JSX.Element}
 */
const HeroPicker = props => {
  const { value, onChange, disabled = false, idPrefix } = props;
  const intl = useIntl();
  const count = heroCount(value);
  const isFull = count >= MAX_HERO_PICKS;
  const universeName = id => intl.formatMessage({ id: `HeroDrop.heroes.universe.${id}` });
  const tap = (kind, item) => () => onChange(toggleHero(value, kind, item));
  const withCharacters = configHeroes.universes.filter(u => u.characters?.length > 0);

  return (
    <div className={css.picker}>
      <section className={css.group} aria-labelledby={`${idPrefix}-universes`}>
        <h2 id={`${idPrefix}-universes`} className={css.groupTitle}>
          <FormattedMessage id="HeroDrop.heroes.universes" />
        </h2>
        <div className={css.chips}>
          {configHeroes.universes.map(u => {
            const picked = value.universes.includes(u.id);
            return (
              <Chip
                key={u.id}
                picked={picked}
                disabled={disabled || (isFull && !picked)}
                onClick={tap('universes', u.id)}
              >
                {universeName(u.id)}
              </Chip>
            );
          })}
        </div>
      </section>

      {withCharacters.length > 0 ? (
        <h2 className={css.groupTitle}>
          <FormattedMessage id="HeroDrop.heroes.characters" />
        </h2>
      ) : null}
      {withCharacters.map(u => (
        <section key={u.id} className={css.group} aria-labelledby={`${idPrefix}-${u.id}`}>
          <h3 id={`${idPrefix}-${u.id}`} className={css.universeName}>
            {universeName(u.id)}
          </h3>
          <div className={css.chips}>
            {u.characters.map(name => {
              const picked = value.characters.includes(name);
              return (
                <Chip
                  key={name}
                  picked={picked}
                  disabled={disabled || (isFull && !picked)}
                  onClick={tap('characters', name)}
                >
                  {name}
                </Chip>
              );
            })}
          </div>
        </section>
      ))}

      <p className={css.count} role="status">
        <FormattedMessage
          id={isFull ? 'HeroDrop.heroes.countFull' : 'HeroDrop.heroes.count'}
          values={{ count, max: MAX_HERO_PICKS }}
        />
      </p>
    </div>
  );
};

export default HeroPicker;
