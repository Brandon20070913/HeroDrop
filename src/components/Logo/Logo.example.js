import React from 'react';

import Logo from './Logo';

// The sticker on the two backgrounds it sits on: the dark header and a white page.
const LogoOnBackground = props => {
  const { backgroundColor } = props;
  return (
    <div style={{ display: 'flex', padding: '18px 32px', backgroundColor }}>
      <Logo />
    </div>
  );
};

export const StickerOnDarkHeader = {
  component: LogoOnBackground,
  props: { backgroundColor: 'var(--hd-ink)' },
  group: 'logo',
};

export const StickerOnWhite = {
  component: LogoOnBackground,
  props: { backgroundColor: 'var(--hd-white)' },
  group: 'logo',
};
