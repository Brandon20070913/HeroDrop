import StickerTag from './StickerTag';

export const Small = {
  component: StickerTag,
  props: { children: 'New' },
  group: 'HeroDrop',
};

export const Large = {
  component: StickerTag,
  props: { size: 'large', children: 'Grand opening' },
  group: 'HeroDrop',
};

export const InkLabel = {
  component: StickerTag,
  props: { tone: 'ink', tilted: false, children: 'Grand opening' },
  group: 'HeroDrop',
};
