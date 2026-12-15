import React from 'react';
import '@testing-library/jest-dom';

import { renderWithProviders as render, testingLibrary } from '../../../util/testHelpers';
import ItemFacts from '../CapeSwapItemFacts/ItemFacts';

import ConditionCard from './ConditionCard';

const { screen, within } = testingLibrary;

const GRADES = ['new-sealed', 'like-new', 'very-good', 'good', 'fair'];

describe('ConditionCard (trust rebuild 1-2)', () => {
  it.each(GRADES)('marks %s on the five-step scale, best first', grade => {
    render(<ConditionCard publicData={{ condition: grade }} listingFields={[]} />);
    const scale = screen.getByRole('list', { name: 'HeroDrop.conditionCard.scaleLabel' });
    const steps = within(scale).getAllByRole('listitem');
    expect(steps.map(s => s.textContent)).toEqual(GRADES.map(g => `HeroDrop.grades.${g}.name`));
    const marked = steps.filter(s => s.getAttribute('aria-current') === 'true');
    expect(marked).toHaveLength(1);
    expect(marked[0]).toHaveTextContent(`HeroDrop.grades.${grade}.name`);
    expect(screen.getByText(`HeroDrop.grades.${grade}.definition`)).toBeInTheDocument();
  });

  it('links to the grading guide, on the listing category tab', () => {
    render(
      <ConditionCard
        publicData={{ condition: 'good', categoryLevel1: 'statues' }}
        listingFields={[]}
      />
    );
    expect(screen.getByRole('link', { name: 'HeroDrop.gradingGuide.link' })).toHaveAttribute(
      'href',
      '/grading-guide?category=statues'
    );
  });

  it('shows box, contents, flaws with the seller words, and "Not graded"', () => {
    render(
      <ConditionCard
        publicData={{
          condition: 'very-good',
          box: 'opened',
          contents: 'complete',
          flaws: 'minor',
          conditionNote: 'Two small spine ticks, shown in photo 5.',
        }}
        listingFields={[]}
      />
    );
    expect(screen.getByText('HeroDrop.condition.box.opened')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.condition.contents.complete')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.condition.flaws.minor')).toBeInTheDocument();
    expect(screen.getByText('Two small spine ticks, shown in photo 5.')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.conditionCard.notGraded')).toBeInTheDocument();
  });

  it('leaves the box answer out on a comic, even one saved earlier (Extra 1)', () => {
    const publicData = {
      categoryLevel1: 'comics',
      condition: 'very-good',
      box: 'opened',
      contents: 'complete',
      flaws: 'minor',
    };
    const { unmount } = render(<ConditionCard publicData={publicData} listingFields={[]} />);
    expect(screen.queryByText('HeroDrop.conditionCard.box')).toBeNull();
    expect(screen.queryByText('HeroDrop.condition.box.opened')).toBeNull();
    expect(screen.getByText('HeroDrop.condition.contents.complete')).toBeInTheDocument();
    expect(screen.getByText('HeroDrop.condition.flaws.minor')).toBeInTheDocument();
    unmount();
    render(<ItemFacts publicData={publicData} />);
    expect(screen.queryByText('HeroDrop.condition.box.opened')).toBeNull();
    expect(screen.getByText('HeroDrop.condition.contents.complete')).toBeInTheDocument();
  });

  it('shows a graded item with its certificate number', () => {
    render(
      <ConditionCard
        publicData={{
          condition: 'like-new',
          gradingCompany: 'cgc',
          gradeScore: '9.8',
          certNumber: '4001234001',
        }}
        listingFields={[]}
      />
    );
    expect(screen.queryByText('HeroDrop.conditionCard.notGraded')).toBeNull();
    expect(screen.getByText('HeroDrop.conditionCard.certNumber')).toBeInTheDocument();
  });

  it('shows nothing for a listing with no condition at all', () => {
    const { container } = render(<ConditionCard publicData={{}} listingFields={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('leaves the condition out of the box contents section, so it shows once', () => {
    render(
      <ItemFacts
        hideCondition
        publicData={{
          box: 'opened',
          flaws: 'minor',
          conditionNote: 'A line',
          boxContents: { items: [{ name: 'Stand', count: 1, have: true }] },
        }}
      />
    );
    expect(
      screen.getByRole('heading', { name: 'HeroDrop.itemFacts.inTheBox' })
    ).toBeInTheDocument();
    expect(screen.queryByText('HeroDrop.itemFacts.title')).toBeNull();
    expect(screen.queryByText('HeroDrop.condition.box.opened')).toBeNull();
    expect(screen.queryByText('A line')).toBeNull();
    expect(screen.getByText('Stand')).toBeInTheDocument();
  });
});
