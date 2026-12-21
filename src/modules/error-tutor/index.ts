/** Server-only readers: the pages pass the request's client and user (P-9). */
export {
  getTutorAvailability,
  tutorAvailability,
  type TutorAvailability,
} from './actions/get-tutor-availability';
export {
  IMPORTED_TUTORINGS_LIMIT,
  getTutoringSelection,
  type ImportedTutoringLink,
  type TutoringRequestLink,
  type TutoringSelection,
  type TutoringSelectionEntry,
} from './actions/get-tutoring-selection';
export {
  getTutoring,
  type Tutoring,
  type TutoringCheck,
  type TutoringExplanationItem,
  type TutoringPreview,
  type TutoringPreviewCard,
  type TutoringPreviewItem,
} from './actions/get-tutoring';
export { TutoringSelection as TutoringSelectionView } from './components/TutoringSelection';
export { TutoringRequestView } from './components/TutoringRequestView';
export { TutoringPreview as TutoringPreviewForm } from './components/TutoringPreview';
export { TutoringExplanation } from './components/TutoringExplanation';
export { startErrorTutoring } from './actions/start-error-tutoring';
export { submitErrorTutoring } from './actions/submit-error-tutoring';
export { confirmErrorTutoring } from './actions/confirm-error-tutoring';
export { discardErrorTutoring } from './actions/discard-error-tutoring';
export {
  INITIAL_TUTORING_FORM_STATE,
  TUTORING_FIELDS,
  TUTORING_MESSAGES,
  type TutoringFormState,
} from './actions/form-state';
export { TUTOR_ROUTE, tutorHref, tutoringHref } from './actions/routes';
export { getCorrectionTutorHref } from './actions/get-correction-tutor-href';
/** Pure: whether a fresh answer qualifies for the tutor, for the practice correction link (CA-22). */
export {
  MAX_TUTORING_QUESTIONS,
  tutoringOutcome,
  type TutoringIssue,
  type TutoringOutcome,
} from './domain';
