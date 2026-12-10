import React from 'react';
import { Form as FinalForm } from 'react-final-form';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import messages from '../../../../translations/en.json';
import { useAiFeatures } from '../../../../util/capeswapAi';
import { postJson } from '../../../../util/capeswapOneTap';
import {
  factTagsFilterField,
  wantedFactTags,
  withFactTagsFilter,
} from '../../../../util/capeswapFactTags';
import { isFilterEnabled } from '../../../../util/search';
import { groupListingFieldConfigs } from '../../../SearchPage/SearchPage.shared';
import { factTagMatches } from '../../../SearchPage/useFactTagsSearch';

import {
  FactTagsFields,
  factTagsInitialValues,
  factTagsUpdate,
  fieldsForFactTagsForm,
} from './FactTagsFields';

jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: jest.fn(),
}));
jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  postJson: jest.fn(),
}));

const { screen, userEvent, waitFor, within } = testingLibrary;

let latest = null;
const renderGroup = (initialValues = {}, options = {}) =>
  render(
    <FinalForm
      onSubmit={() => {}}
      initialValues={initialValues}
      render={({ values }) => {
        latest = values;
        return <FactTagsFields formId="details." listingId="listing-1" />;
      }}
    />,
    { messages, ...options }
  );

// Console's older fields, as the site's settings hold them
const olderFields = [
  {
    key: 'comicFeatures',
    schemaType: 'multi-enum',
    categoryConfig: { limitToCategoryIds: true, categoryIds: ['comics'] },
    enumOptions: ['key-issue', 'first-appearance', 'variant-cover', 'signed'].map(option => ({
      option,
      label: option,
    })),
  },
  {
    key: 'retired',
    schemaType: 'enum',
    categoryConfig: { limitToCategoryIds: true, categoryIds: ['lego-sets'] },
    enumOptions: [{ option: 'retired', label: 'Retired' }, { option: 'current', label: 'Current' }],
  },
];

beforeEach(() => {
  latest = null;
  useAiFeatures.mockReturnValue({ factTags: false });
  postJson.mockReset();
});

describe('Collector fact tags in the listing form (22 features, 21)', () => {
  it('offers the five facts, and the note once Key issue is ticked', async () => {
    const user = userEvent.setup();
    renderGroup(factTagsInitialValues({}));
    const group = screen.getByRole('group', { name: 'Collector facts' });
    ['Key issue', 'Retired', 'Exclusive', 'Chase', 'Variant cover'].forEach(name =>
      expect(within(group).getByRole('checkbox', { name })).not.toBeChecked()
    );
    expect(screen.queryByLabelText('Key issue note (optional)')).toBe(null);

    await user.click(within(group).getByRole('checkbox', { name: 'Key issue' }));
    const note = screen.getByLabelText('Key issue note (optional)');
    expect(note).toHaveAttribute('maxlength', '60');
    await user.type(note, '1st appearance of Venom');
    expect(latest.capeswapFactTags).toEqual(['key-issue']);
    expect(latest.capeswapKeyIssueNote).toBe('1st appearance of Venom');
    expect(screen.getByText('23 of 60')).toBeInTheDocument();
  });

  it('starts from the listing, also from an older listing’s fields', () => {
    expect(factTagsInitialValues({ factTags: ['chase'], keyIssueNote: ' x ' })).toEqual({
      capeswapFactTags: ['chase'],
      capeswapKeyIssueNote: 'x',
    });
    expect(factTagsInitialValues({ retired: 'retired' }).capeswapFactTags).toEqual(['retired']);
  });

  it('saves the tags and the note, with the older fields in step where they apply', () => {
    const save = (values, categories, fieldValues) =>
      factTagsUpdate(values, true, {
        listingFields: olderFields,
        listingType: 'sell-new-products',
        categories,
        fieldValues,
      });
    // A comic: "Comic features" is kept in step, "Retired" is not a comic field
    expect(
      save(
        { capeswapFactTags: ['key-issue', 'retired'], capeswapKeyIssueNote: ' Venom ' },
        { categoryLevel1: 'comics' },
        { comicFeatures: ['signed', 'variant-cover'] }
      )
    ).toEqual({
      factTags: ['key-issue', 'retired'],
      keyIssueNote: 'Venom',
      comicFeatures: ['signed', 'key-issue'],
      retired: null,
    });
    // A LEGO set: the other way round, and no note without Key issue
    expect(
      save(
        { capeswapFactTags: ['retired'], capeswapKeyIssueNote: 'left over' },
        { categoryLevel1: 'lego-sets' },
        { comicFeatures: null }
      )
    ).toEqual({
      factTags: ['retired'],
      keyIssueNote: null,
      comicFeatures: null,
      retired: 'retired',
    });
    // Off: nothing is saved
    expect(factTagsUpdate({ capeswapFactTags: ['chase'] }, false, {})).toEqual({});
  });

  it('leaves the older fields’ doubled choices out of the form only while it is on', () => {
    const shown = fieldsForFactTagsForm(olderFields, true);
    expect(shown.map(f => f.key)).toEqual(['comicFeatures']);
    expect(shown[0].enumOptions.map(o => o.option)).toEqual(['first-appearance', 'signed']);
    expect(fieldsForFactTagsForm(olderFields, false)).toBe(olderFields);
  });

  it('shows nothing while the feature is off', () => {
    const { container } = renderGroup(
      {},
      { initialState: { capeswapFeatures22: { switches: { factTags: false } } } }
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe('Collector fact tags: the AI suggests, the seller confirms', () => {
  it('has no Suggest button while the AI is off', () => {
    renderGroup({ title: 'Amazing Spider-Man 300' });
    expect(screen.queryByRole('button', { name: 'Suggest tags' })).toBe(null);
  });

  it('lists the AI’s tags with their reasons and ticks nothing until Add is tapped', async () => {
    const user = userEvent.setup();
    useAiFeatures.mockReturnValue({ factTags: true });
    postJson.mockResolvedValue({
      ok: true,
      tags: [
        { tag: 'key-issue', reason: 'Collectors know this issue as a key.' },
        { tag: 'made-up', reason: 'Not a tag.' },
      ],
      keyIssueNote: '1st appearance of Venom',
    });
    renderGroup({ title: 'Amazing Spider-Man 300', description: 'Newsstand copy.' });
    await user.click(screen.getByRole('button', { name: 'Suggest tags' }));
    await waitFor(() =>
      expect(screen.getByText('Collectors know this issue as a key.')).toBeInTheDocument()
    );
    expect(postJson).toHaveBeenCalledWith('/api/ai/fact-tags', {
      listingId: 'listing-1',
      title: 'Amazing Spider-Man 300',
      description: 'Newsstand copy.',
    });
    expect(screen.queryByText('Not a tag.')).toBe(null);
    // Suggested, not ticked
    expect(screen.getByRole('checkbox', { name: 'Key issue' })).not.toBeChecked();
    expect(latest.capeswapFactTags || []).toEqual([]);

    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('checkbox', { name: 'Key issue' })).toBeChecked();
    // The note is offered once Key issue is ticked, and is the seller's to take
    expect(latest.capeswapKeyIssueNote || '').toBe('');
    await user.click(screen.getByRole('button', { name: 'Use this note' }));
    expect(latest.capeswapKeyIssueNote).toBe('1st appearance of Venom');
  });

  it('asks for a title first, and says so when the AI has nothing', async () => {
    const user = userEvent.setup();
    useAiFeatures.mockReturnValue({ factTags: true });
    const first = renderGroup({ title: '' });
    await user.click(screen.getByRole('button', { name: 'Suggest tags' }));
    expect(screen.getByText('Type a title first, then try again.')).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();
    first.unmount();

    postJson.mockResolvedValue({ ok: true, tags: [], keyIssueNote: '' });
    renderGroup({ title: 'Plain figure' });
    await user.click(screen.getByRole('button', { name: 'Suggest tags' }));
    await waitFor(() =>
      expect(screen.getByText('No tags suggested. Tick any that are true.')).toBeInTheDocument()
    );
  });
});

describe('Collector fact tags as a search filter (22 features, 21)', () => {
  const intl = { formatMessage: ({ id }) => messages[id] };

  it('is a tick list of the five tags', () => {
    const field = factTagsFilterField(intl);
    expect(field).toMatchObject({
      key: 'factTags',
      scope: 'public',
      schemaType: 'multi-enum',
      filterConfig: { indexForSearch: true, label: 'Collector facts', searchMode: 'has_any' },
    });
    // The search page's own rules: it is drawn, with the other secondary filters
    expect(isFilterEnabled(field.filterConfig)).toBe(true);
    const [primary, secondary] = groupListingFieldConfigs([field], ['sell-new-products']);
    expect(primary).toEqual([]);
    expect(secondary.map(f => f.key)).toEqual(['factTags']);
    expect(field.enumOptions.map(o => o.label)).toEqual([
      'Key issue',
      'Retired',
      'Exclusive',
      'Chase',
      'Variant cover',
    ]);
  });

  it('is added to the search page’s fields only while the feature is on', () => {
    const config = { listing: { listingFields: [{ key: 'universe' }] } };
    expect(withFactTagsFilter(config, true, intl).listing.listingFields.map(f => f.key)).toEqual([
      'universe',
      'factTags',
    ]);
    expect(withFactTagsFilter(config, false, intl)).toBe(config);
    // A Console field with the same key wins
    const own = { listing: { listingFields: [{ key: 'factTags' }] } };
    expect(withFactTagsFilter(own, true, intl)).toBe(own);
  });

  it('keeps only the listings that match the filter in the search address', () => {
    const listing = (id, factTags) => ({ id, attributes: { publicData: { factTags } } });
    const all = [listing('a', ['key-issue']), listing('b', ['chase', 'retired']), listing('c')];
    expect(factTagMatches(all, '?pub_factTags=has_any%3Akey-issue%2Cchase').map(l => l.id)).toEqual(
      ['a', 'b']
    );
    expect(factTagMatches(all, '?pub_factTags=has_any%3Aexclusive')).toEqual([]);
    // No filter, or only tags that don't exist: every listing stays
    expect(factTagMatches(all, '?keywords=venom')).toBe(all);
    expect(factTagMatches(all, '?pub_factTags=has_any%3Anope')).toBe(all);
    expect(factTagMatches(all, undefined)).toBe(all);
  });

  it('reads the tags a search address asks for', () => {
    expect(wantedFactTags('has_any:key-issue,chase,nope')).toEqual(['key-issue', 'chase']);
    expect(wantedFactTags('retired')).toEqual(['retired']);
    expect(wantedFactTags(undefined)).toEqual([]);
  });
});
