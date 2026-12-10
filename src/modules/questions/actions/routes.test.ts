import { describe, expect, it } from 'vitest';
import {
  externalResultsRoute,
  generateRoute,
  importRequestRoute,
  paperDetailRoute,
  practiceRoute,
} from './routes';

describe('practiceRoute', () => {
  it('carries only the topic when no filter was chosen', () => {
    expect(practiceRoute({ topicId: 'banco_dados' })).toBe('/questions/practice?topic=banco_dados');
  });

  it('keeps boards, layer and year in the URL and adds the answer to show the correction', () => {
    expect(
      practiceRoute(
        {
          topicId: 'redes',
          examBoardIds: ['fcc', 'cebraspe'],
          layer: 'all_agencies',
          sinceYear: 2000,
        },
        'abc',
      ),
    ).toBe(
      '/questions/practice?topic=redes&board=fcc%2Ccebraspe&layer=all_agencies&since=2000&answer=abc',
    );
  });

  it('omits an empty list of boards', () => {
    expect(practiceRoute({ topicId: 'redes', examBoardIds: [] })).toBe(
      '/questions/practice?topic=redes',
    );
  });
});

describe('prefilled routes', () => {
  it('prefills the generation form from a coverage gap', () => {
    expect(generateRoute({ topicId: 'ia_ml', examBoardId: 'cebraspe' })).toBe(
      '/questions/generate?topic=ia_ml&board=cebraspe',
    );
    expect(generateRoute()).toBe('/questions/generate');
  });

  it('prefills the topic of the external result form', () => {
    expect(externalResultsRoute({ topicId: 'redes' })).toBe('/questions/external?topic=redes');
    expect(externalResultsRoute()).toBe('/questions/external');
  });

  it('builds the request and paper pages', () => {
    expect(importRequestRoute('r1')).toBe('/questions/import/r1');
    expect(paperDetailRoute('p1')).toBe('/questions/papers/p1');
  });
});
