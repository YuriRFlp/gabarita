import type { ExternalResultEntry, ExternalResults } from '../actions/get-external-results';

export function externalEntry(changes: Partial<ExternalResultEntry> = {}): ExternalResultEntry {
  return {
    id: 'r-1',
    topicId: 'bd',
    examBoardId: 'fcc',
    platform: 'Plataforma Fictícia',
    questionCount: 20,
    correctCount: 15,
    guessedCorrectCount: 3,
    answeredOn: '2026-03-09',
    createdAt: new Date('2026-03-09T12:00:00Z'),
    topicName: 'Banco de dados',
    examBoardName: 'FCC',
    firmCorrect: 12,
    ...changes,
  };
}

export function externalResults(changes: Partial<ExternalResults> = {}): ExternalResults {
  return {
    volume: {
      last7Days: { inApp: 4, external: 20, total: 24 },
      last30Days: { inApp: 10, external: 50, total: 60 },
    },
    results: [],
    topics: [
      { id: 'redes', name: 'Redes' },
      { id: 'bd', name: 'Banco de dados' },
    ],
    examBoards: [
      { id: 'fcc', name: 'FCC', defaultFormat: 'multiple_choice' },
      { id: 'cesp', name: 'Cebraspe', defaultFormat: 'true_false' },
    ],
    platforms: ['Plataforma Fictícia', 'Outra Plataforma'],
    defaults: { topicId: null, answeredOn: '2026-03-10' },
    notice: null,
    confirmDelete: null,
    confirmNotFound: false,
    ...changes,
  };
}
