import React, { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { FormattedMessage } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { heroesOf, saveHeroes } from '../../util/capeswapHeroes';
import { PrimaryButton } from '../Button/Button';

import HeroPicker from './HeroPicker';
import css from './CapeSwapHeroes.module.css';

const same = (a, b) =>
  a.universes.join('|') === b.universes.join('|') &&
  a.characters.join('|') === b.characters.join('|');

/**
 * CapeSwap Pick your heroes (22 features, 24) in account settings: the member's picks, to
 * change any time. Nothing while the feature is off or nobody is signed in.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const HeroesSetting = () => {
  const dispatch = useDispatch();
  const isOn = useFeature22('pickHeroes');
  const currentUser = useSelector(state => state.user?.currentUser);
  const saved = heroesOf(currentUser);
  const savedKey = JSON.stringify(saved);
  const [picks, setPicks] = useState(saved);
  const [status, setStatus] = useState('idle'); // idle | saving | saved | failed
  // The account loads after the page: start from what it holds
  useEffect(() => {
    setPicks(JSON.parse(savedKey));
  }, [savedKey]);

  if (!isOn || !currentUser?.id) {
    return null;
  }
  const save = () => {
    setStatus('saving');
    dispatch(saveHeroes(picks)).then(ok => setStatus(ok ? 'saved' : 'failed'));
  };

  return (
    <section className={css.setting} aria-labelledby="capeswap-heroes-setting-title">
      <h2 id="capeswap-heroes-setting-title" className={css.settingTitle}>
        <FormattedMessage id="HeroDrop.heroes.setting.title" />
      </h2>
      <p className={css.intro}>
        <FormattedMessage id="HeroDrop.heroes.setting.intro" />
      </p>
      <HeroPicker
        idPrefix="capeswap-heroes-setting"
        value={picks}
        disabled={status === 'saving'}
        onChange={next => {
          setPicks(next);
          setStatus('idle');
        }}
      />
      <div className={css.actions}>
        <PrimaryButton
          type="button"
          className={css.save}
          onClick={save}
          inProgress={status === 'saving'}
          disabled={status === 'saving' || same(picks, saved)}
        >
          <FormattedMessage id="HeroDrop.heroes.setting.save" />
        </PrimaryButton>
        <span className={css.status} role="status">
          {status === 'saved' ? <FormattedMessage id="HeroDrop.heroes.saved" /> : null}
          {status === 'failed' ? <FormattedMessage id="HeroDrop.heroes.saveFailed" /> : null}
        </span>
      </div>
    </section>
  );
};

export default HeroesSetting;
