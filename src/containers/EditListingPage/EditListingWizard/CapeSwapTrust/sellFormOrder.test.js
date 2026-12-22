import trust from '../../../../config/configCapeSwapTrust';
import {
  conditionStepMissing,
  gradedInitialValues,
  gradedGuessOf,
  gradedSuggestionOf,
  gradedUpdateFromValues,
  isConditionStepDone,
  withoutSellFormStepFields,
} from '../../../../util/capeswapGrades';
import { tabsForListingType } from '../EditListingWizard';

const purchase = { listingType: 'sell', transactionType: { process: 'default-purchase' } };
const firstsOff = {};

const conditionField = {
  key: 'condition',
  schemaType: 'enum',
  enumOptions: ['new-sealed', 'like-new', 'very-good', 'good', 'fair'].map(option => ({
    option,
    label: option,
  })),
};
const listingFields = [
  { key: 'universe' },
  conditionField,
  { key: 'gradingCompany' },
  { key: 'gradeScore' },
  { key: 'certNumber' },
  { key: 'box' },
];

// Runs a check with one switch changed, then puts it back
const withSwitch = (name, value, check) => {
  const before = trust.switches[name];
  trust.switches[name] = value;
  try {
    check();
  } finally {
    trust.switches[name] = before;
  }
};

describe('sell form order (trust rebuild 4-1)', () => {
  it('puts Condition after Details, then Photos, Price and Delivery', () => {
    expect(tabsForListingType('default-purchase', purchase, firstsOff, null, [])).toEqual([
      'details',
      'condition',
      'photos',
      'pricing-and-stock',
      'delivery',
    ]);
  });

  it('keeps the old order with the switch off', () => {
    withSwitch('sellFormOrder', false, () => {
      expect(tabsForListingType('default-purchase', purchase, firstsOff, null, [])).toEqual([
        'details',
        'pricing-and-stock',
        'delivery',
        'photos',
      ]);
    });
  });

  it('leaves the grade, Box, Contents, Flaws and the graded fields out of the Details step', () => {
    expect(withoutSellFormStepFields(listingFields).map(f => f.key)).toEqual(['universe']);
    withSwitch('sellFormOrder', false, () => {
      expect(withoutSellFormStepFields(listingFields)).toBe(listingFields);
    });
  });

  it("can't go on from the Condition step without a grade and a Flaws answer", () => {
    expect(conditionStepMissing({}, listingFields)).toEqual(['grade', 'flaws']);
    expect(conditionStepMissing({ condition: 'graded', flaws: 'none' }, listingFields)).toEqual([
      'grade',
    ]);
    expect(isConditionStepDone({ condition: 'good', flaws: 'none' }, listingFields)).toBe(true);
    // Without a Condition field in Console, only the Flaws answer is asked for
    expect(conditionStepMissing({ flaws: 'none' }, [])).toEqual([]);
  });

  it('needs a description for a flaw while the grade cards are on (4-2)', () => {
    const answers = { condition: 'very-good', flaws: 'minor', conditionNote: '  ' };
    expect(conditionStepMissing(answers, listingFields)).toEqual(['note']);
    expect(isConditionStepDone({ ...answers, conditionNote: 'Spine tick.' }, listingFields)).toBe(
      true
    );
    expect(isConditionStepDone({ ...answers, flaws: 'none' }, listingFields)).toBe(true);
    withSwitch('gradeCards', false, () => {
      expect(isConditionStepDone(answers, listingFields)).toBe(true);
    });
  });

  it('starts "Professionally graded?" from what the listing has', () => {
    expect(gradedInitialValues({ condition: 'good' })).toEqual({
      capeswapGraded: 'no',
      capeswapGradingCompany: '',
      capeswapGradeScore: '',
      capeswapCertNumber: '',
    });
    expect(
      gradedInitialValues({ gradingCompany: 'cgc', gradeScore: '9.8', certNumber: ' 4001 ' })
    ).toEqual({
      capeswapGraded: 'yes',
      capeswapGradingCompany: 'cgc',
      capeswapGradeScore: '9.8',
      capeswapCertNumber: '4001',
    });
    // An older listing with only a certificate number shows as graded, so the number is not
    // dropped unseen
    expect(gradedInitialValues({ certNumber: '123' }).capeswapGraded).toBe('yes');
  });

  it('saves the graded answers, and clears them for an item that is not graded', () => {
    expect(
      gradedUpdateFromValues({
        capeswapGraded: 'yes',
        capeswapGradingCompany: 'cgc',
        capeswapGradeScore: ' 9.8 ',
        capeswapCertNumber: '4001234001',
      })
    ).toEqual({
      gradingCompany: 'cgc',
      gradeScore: '9.8',
      certNumber: '4001234001',
      grade: null,
      // RR-12: the same grade for the grade filter
      gradeTimes10: 98,
    });
    expect(
      gradedUpdateFromValues({
        capeswapGraded: 'no',
        capeswapGradingCompany: 'cgc',
        capeswapGradeScore: '9.8',
      })
    ).toEqual({
      gradingCompany: null,
      gradeScore: null,
      certNumber: null,
      grade: null,
      gradeTimes10: null,
    });
  });

  describe('the grade the AI read (RR-12)', () => {
    const draft = (capeswapAi, publicData = {}, state = 'draft') => ({
      attributes: { state, publicData, privateData: { capeswapAi } },
    });
    const field = (value, confidence = 'high') => ({ value, confidence });

    it('keeps a grade only when the label clearly shows it', () => {
      expect(gradedGuessOf({ gradingCompany: field('cgc'), gradeScore: field('9.8') })).toEqual({
        gradedGuess: { company: 'cgc', score: '9.8', certNumber: null },
      });
      expect(gradedGuessOf({ gradeScore: field('9.8', 'medium') })).toEqual({});
      expect(gradedGuessOf({ gradingCompany: field('cgc') })).toEqual({});
      expect(gradedGuessOf(undefined)).toEqual({});
    });

    it('suggests it in an empty price step until the seller has checked the listing', () => {
      const ai = { needsReview: true, gradedGuess: { company: 'cgc', score: '9.8' } };
      expect(gradedSuggestionOf(draft(ai))).toEqual({
        values: {
          capeswapGraded: 'yes',
          capeswapGradingCompany: 'cgc',
          capeswapGradeScore: '9.8',
          capeswapCertNumber: '',
        },
        notes: {
          capeswapGradingCompany: { value: 'cgc', confidence: 'high' },
          capeswapGradeScore: { value: '9.8', confidence: 'high' },
        },
      });
      const nothing = { values: {}, notes: {} };
      expect(gradedSuggestionOf(draft({ ...ai, needsReview: false }))).toEqual(nothing);
      expect(gradedSuggestionOf(draft(ai, {}, 'published'))).toEqual(nothing);
      // The seller's own answer stays
      expect(gradedSuggestionOf(draft(ai, { gradingCompany: 'psa', gradeScore: '8' }))).toEqual(
        nothing
      );
    });

    it('marks what the eBay import filled in', () => {
      const ai = { source: 'ebay', needsReview: true, aiFilledFields: ['title', 'gradeScore'] };
      expect(gradedSuggestionOf(draft(ai, { gradingCompany: 'cgc', gradeScore: '9.6' }))).toEqual({
        values: {},
        notes: { capeswapGradeScore: { value: '9.6', confidence: 'high' } },
      });
    });
  });
});
