// Calendar days in America/Sao_Paulo for tests that cross modules: the source modules may only
// reach another module's domain from their own domain (docs/06).
export {
  addDays,
  calendarDate,
  calendarDayStart,
} from '../../src/modules/questions/domain/index.ts';
export { finalStretchDays } from '../../src/modules/settings/domain/index.ts';
