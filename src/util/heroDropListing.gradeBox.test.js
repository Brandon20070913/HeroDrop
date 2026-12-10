/**
 * Trust rebuild 3-1: a seller profile's listing cards show the grade and the box.
 */
import { createIntl } from './reactIntl';
import en from '../translations/en.json';
import { getGradeAndBoxLabels } from './heroDropListing';

const intl = createIntl({ locale: 'en', messages: en });

describe('Grade and box on a profile card', () => {
  it('a raw item: its grade and its box, "Like New · Opened"', () => {
    expect(getGradeAndBoxLabels([], { condition: 'like-new', box: 'opened' }, intl)).toEqual([
      'Like New',
      'Opened',
    ]);
  });

  it('a graded item: the company and score, no box', () => {
    const publicData = {
      condition: 'graded',
      gradingCompany: 'cgc',
      gradeScore: '9.4',
      box: 'opened',
    };
    const labels = getGradeAndBoxLabels([], publicData, intl);
    expect(labels).toHaveLength(1);
    expect(labels[0]).toContain('9.4');
  });

  it('says "Sealed" once: "New / Sealed", not "New / Sealed · Sealed"', () => {
    const labels = getGradeAndBoxLabels([], { condition: 'new-sealed', box: 'sealed' }, intl);
    expect(labels).toHaveLength(1);
    expect(labels[0]).toMatch(/Sealed/);
  });

  it('leaves out what the listing does not have', () => {
    expect(getGradeAndBoxLabels([], { condition: 'good' }, intl)).toEqual(['Good']);
    expect(getGradeAndBoxLabels([], {}, intl)).toEqual([]);
    expect(getGradeAndBoxLabels([], null, intl)).toEqual([]);
  });
});
