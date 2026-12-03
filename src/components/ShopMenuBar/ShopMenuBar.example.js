import ShopMenuBar from './ShopMenuBar';

// The links come from Console (Content > Top bar), so this shows the real menu.
export const MenuRowAndGuaranteeStrip = {
  component: ShopMenuBar,
  props: { showGuaranteeStrip: true },
  group: 'HeroDrop',
};

export const MenuRowOnly = {
  component: ShopMenuBar,
  props: { showGuaranteeStrip: false },
  group: 'HeroDrop',
};
