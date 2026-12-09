import AnnouncementBar from './AnnouncementBar';

// The styleguide always shows both messages, also while the offer is switched off.
export const TopBar = {
  component: AnnouncementBar,
  props: { offerIsOn: true, showGuarantee: true },
  group: 'HeroDrop',
};

export const GuaranteeOnly = {
  component: AnnouncementBar,
  props: { offerIsOn: false, showGuarantee: true },
  group: 'HeroDrop',
};
