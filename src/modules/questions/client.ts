// Second public entry of the module (ADR-027 item 3): only pieces that are safe in the browser.
// No data/, no Supabase, no reader that touches next/headers; eslint.config.mjs enforces it.
export { CommentaryMarkdown } from './components/CommentaryMarkdown';
export { QuestionChoices, spokenAnswer } from './components/QuestionChoices';
export { QuestionSheet } from './components/QuestionSheet';
export { RichText } from './components/RichText';
export { originLabel } from './actions/display';
export { PRACTICE_ROUTE } from './actions/routes';
