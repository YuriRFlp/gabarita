import type { TutoringIssue } from '../domain';

/** Names of the fields of the tutor's forms, shared by the components and the actions. */
export const TUTORING_FIELDS = {
  /** Selection: one checkbox per question, value = question id, in the order shown. */
  question: 'question',
  /** Hidden field of the request forms (check, import, discard). */
  requestId: 'requestId',
  /** Textarea "Resposta do Claude". */
  response: 'response',
  /** Preview: one checkbox per card, value = cardCheckKey(questionId, index). */
  card: 'card',
} as const;

/** State of the tutor's forms under useActionState; generating and discarding redirect on success. */
export type TutoringFormState =
  | { status: 'idle' }
  | {
      status: 'error';
      message: string;
      issues?: ReadonlyArray<TutoringIssue>;
      /** The checked question ids, to refill the selection after a plain (no JavaScript) post. */
      selected?: ReadonlyArray<string>;
      /** The pasted text, to refill the textarea after a plain post. */
      pasted?: string;
    }
  | { status: 'imported'; created: number };

export const INITIAL_TUTORING_FORM_STATE: TutoringFormState = { status: 'idle' };

export const TUTORING_MESSAGES = {
  aiOff: 'A IA está desligada. O tutor de erros não está disponível.',
  apiNotAvailable: 'O modo API ainda não está disponível.',
  closed: 'Esta tutoria já foi importada ou descartada.',
  notFound: 'Tutoria não encontrada.',
  loadFailed: 'Não foi possível carregar suas respostas.',
  startFailed: 'Não foi possível gerar o pacote. Tente de novo.',
  checkFailed: 'Não foi possível conferir a resposta. Tente de novo.',
  checkIssues: 'A resposta do Claude tem problemas. Corrija e confira de novo.',
  notChecked: 'Cole a resposta do Claude e confira antes de importar.',
  importFailed: 'Não foi possível importar. Nada foi gravado.',
  discardFailed: 'Não foi possível descartar. Tente de novo.',
  alreadyExplained: (order: number) => `A questão ${order} já foi explicada em outra tutoria.`,
} as const;
