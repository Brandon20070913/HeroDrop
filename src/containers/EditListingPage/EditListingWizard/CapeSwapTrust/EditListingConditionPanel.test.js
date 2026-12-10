import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';

import EditListingConditionPanel from './EditListingConditionPanel';

jest.mock('../../../../util/capeswapAi', () => ({
  ...jest.requireActual('../../../../util/capeswapAi'),
  useAiFeatures: () => ({ condition: true }),
}));
jest.mock('../../../../util/capeswapOneTap', () => ({
  ...jest.requireActual('../../../../util/capeswapOneTap'),
  // A plain function: the test setup resets jest.fn() mocks before each test
  postJson: () => Promise.resolve({ ok: true, line: 'Light spine stress.' }),
}));

const { screen, userEvent, waitFor } = testingLibrary;

const GRADES = ['new-sealed', 'like-new', 'very-good', 'good', 'fair'];
const listingFields = [
  {
    key: 'condition',
    schemaType: 'enum',
    enumOptions: GRADES.map(option => ({ option, label: option })),
  },
];

const listingOf = (publicData = {}, privateData = {}) => ({
  id: { uuid: 'listing-1' },
  type: 'ownListing',
  attributes: {
    title: 'X-Men #1',
    state: 'draft',
    publicData: { categoryLevel1: 'comics', ...publicData },
    privateData,
  },
  images: [],
});

const renderPanel = (listing, onSubmit = jest.fn()) => {
  const intl = { formatMessage: ({ id }) => id };
  render(
    <EditListingConditionPanel
      listing={listing}
      listingFields={listingFields}
      onSubmit={onSubmit}
      submitButtonText="Next"
      disabled={false}
      ready={false}
      panelUpdated={false}
      updateInProgress={false}
      errors={{}}
      intl={intl}
      updatePageTitle={() => null}
    />
  );
  return onSubmit;
};

describe('EditListingConditionPanel (trust rebuild 4-1)', () => {
  it('shows "1. Condition" and "2. Box, contents and flaws" with the guide link', () => {
    renderPanel(listingOf());
    expect(screen.getByText('HeroDrop.sellForm.condition.gradeTitle')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.sellForm.condition.boxTitle')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HeroDrop.gradingGuide.link/ })).toHaveAttribute(
      'href',
      '/grading-guide?category=comics'
    );
  });

  it("doesn't go on without a grade and a Flaws answer", async () => {
    const user = userEvent.setup();
    const onSubmit = renderPanel(listingOf());
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('HeroDrop.sellForm.condition.gradeRequired')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.sellForm.condition.flawsRequired')).toBeInTheDocument();
  });

  it('saves the grade, the three answers and the description', async () => {
    const user = userEvent.setup();
    const onSubmit = renderPanel(listingOf());
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.gradeLabel'),
      'very-good'
    );
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.boxLabel'),
      'no-box'
    );
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.flawsLabel'),
      'minor'
    );
    await user.type(
      screen.getByLabelText('HeroDrop.sellForm.condition.noteLabel'),
      '  Two small spine ticks.  '
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).toHaveBeenCalledWith({
      publicData: {
        condition: 'very-good',
        box: 'no-box',
        contents: null,
        flaws: 'minor',
        conditionNote: 'Two small spine ticks.',
      },
    });
  });

  it("shows Snap and list's guess as a hint and doesn't pick it", () => {
    renderPanel(listingOf({}, { capeswapAi: { conditionGuess: 'like-new' } }));
    expect(screen.getByText('HeroDrop.sellForm.condition.aiGuess')).toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.gradeLabel')).toHaveValue('');
  });

  it('asks an older "Graded" listing for one of the five grades', () => {
    renderPanel(listingOf({ condition: 'graded', flaws: 'none' }));
    expect(screen.getByText('HeroDrop.sellForm.condition.oldGraded')).toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.gradeLabel')).toHaveValue('');
  });

  it('lets the AI write the line from the answers, marked as the AI', async () => {
    const user = userEvent.setup();
    renderPanel(listingOf({ box: 'opened', contents: 'complete', flaws: 'minor' }));
    await user.click(screen.getByRole('button', { name: 'HeroDrop.condition.button' }));
    await waitFor(() => {
      expect(screen.getByLabelText('HeroDrop.sellForm.condition.noteLabel')).toHaveValue(
        'Light spine stress.'
      );
    });
    expect(screen.getByText('HeroDrop.condition.check')).toBeInTheDocument();
  });
});
