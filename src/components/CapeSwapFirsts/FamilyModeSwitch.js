import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { changeFamilyMode } from '../../ducks/capeswapFirsts.duck';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Family Mode (10): the on/off switch in the header, next to "Translate" (inside the
 * menu on phones). Off by default. While it is on, mature listings are hidden.
 *
 * Screen readers hear "Family Mode, switch, on" or "off".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className the header's link style
 * @param {'dark'|'light'} props.tone 'dark' on the dark desktop header, 'light' in the phone menu
 * @returns {JSX.Element|null}
 */
const FamilyModeSwitch = props => {
  const { className, tone = 'dark' } = props;
  const dispatch = useDispatch();
  const featureOn = useFirst('familyMode');
  const on = useSelector(state => !!state?.capeswapFirsts?.familyMode);
  if (!featureOn) {
    return null;
  }
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={classNames(className, css.familySwitch, {
        [css.familySwitchLight]: tone === 'light',
      })}
      onClick={() => dispatch(changeFamilyMode(!on))}
    >
      <span className={css.familyTrack} aria-hidden="true">
        <span className={css.familyThumb} />
      </span>
      <FormattedMessage id="HeroDrop.firsts.family.switch" />
    </button>
  );
};

export default FamilyModeSwitch;
