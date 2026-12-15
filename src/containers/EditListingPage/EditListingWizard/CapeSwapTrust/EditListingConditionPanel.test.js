import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../../util/testHelpers';
import trust from '../../../../config/configCapeSwapTrust';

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

const { screen, userEvent, waitFor, within } = testingLibrary;

const gradeCard = grade => screen.getAllByRole('radio').find(r => r.value === grade);
const checkedGrades = () =>
  screen.queryAllByRole('radio').filter(r => r.name === 'capeswapConditionGrade' && r.checked);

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
    renderPanel(listingOf({ categoryLevel1: 'action-figures' }));
    expect(screen.getByText('HeroDrop.sellForm.condition.gradeTitle')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.sellForm.condition.boxTitle')).toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.boxLabel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HeroDrop.gradingGuide.link/ })).toHaveAttribute(
      'href',
      '/grading-guide?category=action-figures'
    );
  });

  it('asks a comic no Box question: "2. Contents and flaws"', () => {
    renderPanel(listingOf());
    expect(screen.getByText('HeroDrop.sellForm.condition.noBoxTitle')).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.sellForm.condition.boxTitle')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('HeroDrop.sellForm.condition.boxLabel')).not.toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.contentsLabel')).toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.flawsLabel')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /HeroDrop.gradingGuide.link/ })).toHaveAttribute(
      'href',
      '/grading-guide?category=comics'
    );
  });

  it('keeps the box answer a comic saved earlier, without asking it', async () => {
    const user = userEvent.setup();
    const onSubmit = renderPanel(listingOf({ box: 'opened' }));
    await user.click(gradeCard('like-new'));
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.flawsLabel'),
      'none'
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).toHaveBeenCalledWith({
      publicData: {
        condition: 'like-new',
        box: 'opened',
        contents: null,
        flaws: 'none',
        conditionNote: null,
      },
    });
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
    const onSubmit = renderPanel(listingOf({ categoryLevel1: 'action-figures' }));
    await user.click(gradeCard('very-good'));
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.boxLabel'),
      'no-box'
    );
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.flawsLabel'),
      'minor'
    );
    await user.type(
      screen.getByLabelText('HeroDrop.sellForm.condition.noteLabelRequired'),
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
    expect(checkedGrades()).toHaveLength(0);
  });

  it('asks an older "Graded" listing for one of the five grades', () => {
    renderPanel(listingOf({ condition: 'graded', flaws: 'none' }));
    expect(screen.getByText('HeroDrop.sellForm.condition.oldGraded')).toBeInTheDocument();
    expect(checkedGrades()).toHaveLength(0);
  });

  it('lets the AI write a comic line from contents and flaws alone', async () => {
    const user = userEvent.setup();
    renderPanel(listingOf({ contents: 'complete', flaws: 'minor' }));
    expect(screen.getByRole('button', { name: 'HeroDrop.condition.button' })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: 'HeroDrop.condition.button' }));
    await waitFor(() => {
      expect(screen.getByLabelText('HeroDrop.sellForm.condition.noteLabelRequired')).toHaveValue(
        'Light spine stress.'
      );
    });
  });

  it('lets the AI write the line from the answers, marked as the AI', async () => {
    const user = userEvent.setup();
    renderPanel(listingOf({ box: 'opened', contents: 'complete', flaws: 'minor' }));
    await user.click(screen.getByRole('button', { name: 'HeroDrop.condition.button' }));
    await waitFor(() => {
      expect(screen.getByLabelText('HeroDrop.sellForm.condition.noteLabelRequired')).toHaveValue(
        'Light spine stress.'
      );
    });
    expect(screen.getByText('HeroDrop.condition.check')).toBeInTheDocument();
  });
});

describe('grade cards (trust rebuild 4-2)', () => {
  it('shows the five grades as cards, best first, each with its definition', () => {
    renderPanel(listingOf({ condition: 'good' }));
    const group = screen.getByRole('radiogroup', {
      name: 'HeroDrop.sellForm.condition.gradeLabel',
    });
    const cards = within(group).getAllByRole('radio');
    expect(cards.map(c => c.value)).toEqual(GRADES);
    GRADES.forEach(g => {
      expect(within(group).getByText(`HeroDrop.grades.${g}.definition`)).toBeInTheDocument();
    });
    expect(gradeCard('good')).toBeChecked();
    expect(screen.getByText('HeroDrop.sellForm.condition.pickLower')).toBeInTheDocument();
  });

  it("can't go on with a flaw and no description", async () => {
    const user = userEvent.setup();
    const onSubmit = renderPanel(listingOf({ condition: 'good', flaws: 'noticeable' }));
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.noteLabelRequired')).toBeRequired();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByText('HeroDrop.sellForm.condition.noteRequired')).toBeInTheDocument();
    expect(screen.getByLabelText('HeroDrop.sellForm.condition.noteLabelRequired')).toHaveFocus();

    // "No flaws" needs no description
    await user.selectOptions(
      screen.getByLabelText('HeroDrop.sellForm.condition.flawsLabel'),
      'none'
    );
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('is a plain list, and the description optional, with the switch off', async () => {
    const before = trust.switches.gradeCards;
    trust.switches.gradeCards = false;
    try {
      const user = userEvent.setup();
      const onSubmit = renderPanel(listingOf({ flaws: 'minor' }));
      expect(screen.queryByRole('radiogroup')).toBeNull();
      await user.selectOptions(
        screen.getByLabelText('HeroDrop.sellForm.condition.gradeLabel'),
        'fair'
      );
      await user.click(screen.getByRole('button', { name: 'Next' }));
      expect(onSubmit).toHaveBeenCalledWith({
        publicData: expect.objectContaining({ condition: 'fair', flaws: 'minor' }),
      });
    } finally {
      trust.switches.gradeCards = before;
    }
  });
});
