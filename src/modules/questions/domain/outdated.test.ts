import { describe, expect, it } from 'vitest';
import {
  MAX_EXCERPT_LENGTH,
  OUTDATED_PATTERNS,
  describeOutdatedMarkIssue,
  findOutdatedCandidates,
  validateOutdatedMark,
  type OutdatedPattern,
} from './outdated';

const FICTITIOUS_PATTERN: OutdatedPattern = {
  id: 'nf1_2013',
  match: /\bnf-1:2013\b|\bnorma ficticia\b/,
  oldNorm: 'NF-1:2013',
  replacedBy: 'NF-1:2022',
  replacedInYear: 2022,
};

function paper(year: number, text: string, number = 1) {
  return { id: `prova-ficticia-${year}`, year, questions: [{ number, text }] };
}

describe('findOutdatedCandidates — CA-70', () => {
  it('returns a candidate with old norm, replacement and high relevance before the replacement year', () => {
    const candidates = findOutdatedCandidates(
      [paper(2015, 'Segundo a NF-1:2013, o controle imaginário é obrigatório.', 42)],
      [FICTITIOUS_PATTERN],
    );
    expect(candidates).toEqual([
      {
        paperId: 'prova-ficticia-2015',
        questionNumber: 42,
        patternId: 'nf1_2013',
        oldNorm: 'NF-1:2013',
        replacedBy: 'NF-1:2022',
        relevance: 'high',
        excerpt: 'Segundo a NF-1:2013, o controle imaginário é obrigatório.',
      },
    ]);
  });

  it('gives low relevance when the paper year equals or follows the replacement year', () => {
    const text = 'A norma fictícia trata de controles.';
    expect(findOutdatedCandidates([paper(2022, text)], [FICTITIOUS_PATTERN])[0]?.relevance).toBe(
      'low',
    );
    expect(findOutdatedCandidates([paper(2024, text)], [FICTITIOUS_PATTERN])[0]?.relevance).toBe(
      'low',
    );
  });

  it('returns nothing without a match', () => {
    expect(findOutdatedCandidates([paper(2015, 'Texto sem norma.')], [FICTITIOUS_PATTERN])).toEqual(
      [],
    );
  });

  it('ignores case and accents', () => {
    expect(
      findOutdatedCandidates([paper(2015, 'NORMA FICTÍCIA em vigor')], [FICTITIOUS_PATTERN]),
    ).toHaveLength(1);
  });

  it('returns one candidate per matched pattern of the same question', () => {
    const other: OutdatedPattern = { ...FICTITIOUS_PATTERN, id: 'nf2', match: /\bnf-2\b/ };
    const candidates = findOutdatedCandidates(
      [paper(2015, 'A NF-1:2013 e a NF-2, e de novo a NF-1:2013.')],
      [FICTITIOUS_PATTERN, other],
    );
    expect(candidates.map((candidate) => candidate.patternId)).toEqual(['nf1_2013', 'nf2']);
  });

  it('cuts the excerpt to 160 characters around the match, with ellipses', () => {
    const filler = 'texto de enchimento fictício '.repeat(12);
    const text = `${filler}conforme a NF-1:2013 vigente ${filler}`;
    const [candidate] = findOutdatedCandidates([paper(2015, text)], [FICTITIOUS_PATTERN]);
    expect(candidate!.excerpt.length).toBeLessThanOrEqual(MAX_EXCERPT_LENGTH);
    expect(candidate!.excerpt).toContain('NF-1:2013');
    expect(candidate!.excerpt.startsWith('…')).toBe(true);
    expect(candidate!.excerpt.endsWith('…')).toBe(true);
  });

  it('keeps the original accents in the excerpt and collapses whitespace', () => {
    const [candidate] = findOutdatedCandidates(
      [paper(2015, 'Ação\n\n  sob a   NORMA FICTÍCIA.')],
      [FICTITIOUS_PATTERN],
    );
    expect(candidate!.excerpt).toBe('Ação sob a NORMA FICTÍCIA.');
  });
});

describe('OUTDATED_PATTERNS — initial list (SPEC-006 § 10.5)', () => {
  function matches(text: string): string[] {
    return findOutdatedCandidates([paper(2015, text)], OUTDATED_PATTERNS).map((c) => c.patternId);
  }

  it.each([
    ['lei_8666', 'Nos termos da Lei nº 8.666/1993, a licitação imaginária...'],
    ['lei_8666', 'O pregão da Lei 10.520/2002 numa situação fictícia'],
    ['lei_8666', 'Pelo regime diferenciado de contratações (RDC), um órgão fictício...'],
    ['itil_v3', 'Na ITIL v3, a fase fictícia de Transição de Serviço...'],
    ['itil_v3', 'Segundo a ITIL, o processo imaginário...'],
    ['cobit_5', 'O COBIT 5 define um princípio fictício.'],
    ['pmbok_6', 'O PMBOK 6ª edição organiza as áreas de conhecimento fictícias.'],
    ['iso27002_2013', 'A ABNT NBR ISO/IEC 27002:2013 tem 14 seções.'],
    ['iso27001_2013', 'O Anexo A da ISO/IEC 27001:2013 traz 114 controles.'],
    ['cnj_182', 'Conforme a Resolução CNJ nº 182/2013, uma contratação fictícia...'],
    ['cnj_211', 'A Res. CNJ 211 instituiu uma estratégia imaginária.'],
    ['cnj_91', 'A Resolução nº 91/2009 do CNJ e um sistema fictício.'],
    ['in_sgd_01_2019', 'A IN SGD/ME nº 1/2019 dispõe sobre contratação fictícia.'],
    ['owasp_2017', 'No OWASP Top 10 2017, a categoria imaginária...'],
    ['wcag_20', 'As diretrizes WCAG 2.0 e o eMAG 3.0 num portal fictício.'],
  ])('%s matches "%s"', (patternId, text) => {
    expect(matches(text)).toContain(patternId);
  });

  it.each([
    'A Lei 14.133/2021 trata de uma licitação fictícia.',
    'Na ITIL 4, o sistema de valor de serviço fictício...',
    'O COBIT 2019 tem um objetivo imaginário.',
    'O PMBOK 7ª edição trata de princípios fictícios.',
    'A ISO/IEC 27002:2022 organiza controles fictícios em temas.',
    'A Resolução CNJ nº 468/2022 regula uma contratação imaginária.',
    'O OWASP Top 10 2021 lista uma falha fictícia.',
    'A WCAG 2.2 traz um critério imaginário.',
    'A Resolução CNJ nº 1820 é imaginária.',
  ])('does not match the current version: "%s"', (text) => {
    expect(matches(text)).toEqual([]);
  });
});

describe('validateOutdatedMark — CA-61, CA-68', () => {
  // 01/12/2026 02:30 UTC is 30/11 at 23h30 in Brasília.
  const NOW = new Date('2026-12-01T02:30:00Z');
  const valid = {
    reason: '  Cobra a NF-1:2013 ',
    replacedBy: ' NF-1:2022 ',
    markedOn: '2026-11-30',
  };

  it('accepts and trims a valid mark', () => {
    expect(validateOutdatedMark(valid, NOW)).toEqual({
      ok: true,
      value: { reason: 'Cobra a NF-1:2013', replacedBy: 'NF-1:2022', markedOn: '2026-11-30' },
    });
  });

  it('rejects a date in the future in America/Sao_Paulo', () => {
    expect(validateOutdatedMark({ ...valid, markedOn: '2026-12-01' }, NOW)).toEqual({
      ok: false,
      issues: ['future_date'],
    });
  });

  it('rejects a date before 2000-01-01', () => {
    expect(validateOutdatedMark({ ...valid, markedOn: '1999-12-31' }, NOW)).toEqual({
      ok: false,
      issues: ['date_too_old'],
    });
  });

  it('requires reason (1 to 500) and replacement (1 to 200)', () => {
    expect(validateOutdatedMark({ ...valid, reason: '  ', replacedBy: '' }, NOW)).toEqual({
      ok: false,
      issues: ['reason_length', 'replaced_by_length'],
    });
    expect(
      validateOutdatedMark({ ...valid, reason: 'r'.repeat(501), replacedBy: 'n'.repeat(201) }, NOW),
    ).toEqual({ ok: false, issues: ['reason_length', 'replaced_by_length'] });
    expect(
      validateOutdatedMark({ ...valid, reason: 'r'.repeat(500), replacedBy: 'n'.repeat(200) }, NOW)
        .ok,
    ).toBe(true);
  });

  it('describes each issue in Portuguese', () => {
    expect(describeOutdatedMarkIssue('reason_length')).toBe(
      'Informe o motivo, com até 500 caracteres.',
    );
    expect(describeOutdatedMarkIssue('replaced_by_length')).toBe(
      'Informe a norma que substitui, com até 200 caracteres.',
    );
    expect(describeOutdatedMarkIssue('future_date')).toBe(
      'A data da marcação não pode estar no futuro.',
    );
    expect(describeOutdatedMarkIssue('date_too_old')).toBe(
      'A data da marcação não pode ser anterior a 01/01/2000.',
    );
  });
});
