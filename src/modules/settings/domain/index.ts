export {
  THEME_PREFERENCES,
  DEFAULT_THEME_PREFERENCE,
  themeAttribute,
  parseThemePreference,
  themeToSync,
  type ThemePreference,
} from './theme-preference';
export { validateStudyTarget, type StudyTarget } from './study-target';
export {
  FINAL_STRETCH_WEEKS,
  MAX_EXAM_DATE_YEARS_AHEAD,
  calendarDaysBetween,
  daysUntilExam,
  examDateRange,
  examPhase,
  finalStretchDays,
  resolveExamDateOnSave,
  validateExamDate,
  type ExamDateError,
  type ExamPhase,
} from './exam-date';
