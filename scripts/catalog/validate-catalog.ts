// Rules between the catalog files that a schema per file cannot see (SPEC-008, CA-6 and CA-7).
import { basename } from 'node:path';
import {
  examStatusOrder,
  isNoticePublished,
} from '../../src/modules/catalog/domain/exam-status.ts';
import type { ExamEntry, ExamPositionEntry, LoadedCatalog } from './catalog-schema.ts';

export type CatalogIssue = { file: string; path: string; message: string };

const COURTS = 'data/catalog/courts.json';
const POSITIONS = 'data/catalog/positions.json';
const RUBRICS = 'data/catalog/rubrics.json';
const BOARDS = 'data/catalog/exam_boards.json';
const TOPICS = 'data/taxonomy/topics.json';
const LEGACY = 'data/catalog/legacy/exams.json';

type Located = { exam: ExamEntry; position: ExamPositionEntry };

export function validateCatalog(catalog: LoadedCatalog): ReadonlyArray<CatalogIssue> {
  const issues: CatalogIssue[] = [];
  const report = (file: string, path: string, message: string) =>
    issues.push({ file, path, message });

  function unique(file: string, path: string, values: ReadonlyArray<string>) {
    const seen = new Set<string>();
    for (const value of values) {
      if (seen.has(value)) report(file, path, `"${value}" está repetido`);
      seen.add(value);
    }
    return seen;
  }

  const boardIds = unique(
    BOARDS,
    'id',
    catalog.examBoards.map((board) => board.id),
  );
  unique(
    RUBRICS,
    'id',
    catalog.rubrics.map((rubric) => rubric.id),
  );
  const rubrics = new Map(catalog.rubrics.map((rubric) => [rubric.id, rubric]));
  for (const rubric of catalog.rubrics) {
    if (!boardIds.has(rubric.exam_board)) {
      report(RUBRICS, `${rubric.id}.exam_board`, `a banca "${rubric.exam_board}" não existe`);
    }
  }

  const usedRubrics = new Set(
    catalog.exams.flatMap(({ exam }) => exam.positions.map((position) => position.essay?.rubric)),
  );
  for (const rubric of catalog.rubrics) {
    if (!usedRubrics.has(rubric.id)) report(RUBRICS, rubric.id, 'nenhum cargo usa esta rubrica');
  }

  const courtIds = unique(
    COURTS,
    'id',
    catalog.courts.map((court) => court.id),
  );
  unique(
    COURTS,
    'acronym',
    catalog.courts.map((court) => court.acronym),
  );
  unique(
    COURTS,
    'name',
    catalog.courts.map((court) => court.name),
  );
  const courtsWithExam = new Set(catalog.exams.flatMap(({ exam }) => exam.courts));
  for (const court of catalog.courts) {
    if (court.national !== (court.states.length === 0)) {
      report(COURTS, `${court.id}.states`, 'só tribunal nacional fica sem lista de UFs');
    }
    unique(COURTS, `${court.id}.states`, court.states);
    if (!court.national && !court.states.includes(court.seat_state)) {
      report(COURTS, `${court.id}.seat_state`, 'a UF da sede deve estar na lista de UFs');
    }
    if (!courtsWithExam.has(court.id) && !court.it_notice) {
      report(COURTS, `${court.id}.it_notice`, 'tribunal sem concurso precisa de "none_known"');
    }
    if (courtsWithExam.has(court.id) && court.it_notice) {
      report(COURTS, `${court.id}.it_notice`, 'tribunal com concurso não pode ter "none_known"');
    }
  }

  const positionIds = unique(
    POSITIONS,
    'id',
    catalog.positions.map((position) => position.id),
  );
  unique(
    POSITIONS,
    'level + specialty',
    catalog.positions.map((position) => `${position.level} ${position.specialty}`),
  );

  const topicIds = unique(
    TOPICS,
    'id',
    catalog.topics.map((topic) => topic.id),
  );
  for (const topic of catalog.topics) {
    unique(
      TOPICS,
      `${topic.id}.subtopics.key`,
      topic.subtopics.map((subtopic) => subtopic.key),
    );
    unique(
      TOPICS,
      `${topic.id}.subtopics.name`,
      topic.subtopics.map((subtopic) => subtopic.name),
    );
  }

  const located = new Map<string, Located>();
  const examIds = new Set<string>();
  for (const { file, exam } of catalog.exams) {
    if (examIds.has(exam.id)) report(file, 'id', `o concurso "${exam.id}" está repetido`);
    examIds.add(exam.id);
    for (const position of exam.positions) {
      if (located.has(position.id)) {
        report(file, `${position.id}.id`, `o cargo "${position.id}" está repetido`);
      }
      located.set(position.id, { exam, position });
    }
  }

  for (const { file, exam } of catalog.exams) {
    if (basename(file, '.json') !== exam.id) {
      report(file, 'id', `"${exam.id}" é diferente do nome do arquivo`);
    }
    unique(file, 'courts', exam.courts);
    exam.courts.forEach((court, index) => {
      if (!courtIds.has(court)) {
        report(file, `courts.${index}`, `o tribunal "${court}" não existe`);
      }
    });
    if (exam.exam_board !== null && !boardIds.has(exam.exam_board)) {
      report(file, 'exam_board', `a banca "${exam.exam_board}" não existe`);
    }
    if (
      exam.exam_board === null &&
      examStatusOrder(exam.status) >= examStatusOrder('board_defined')
    ) {
      report(file, 'exam_board', `falta a banca na situação "${exam.status}"`);
    }
    if (exam.year === null && exam.status !== 'expected') {
      report(file, 'year', `falta o ano na situação "${exam.status}"`);
    }
    if (isNoticePublished(exam.status) && exam.notice_url === null) {
      report(file, 'notice_url', `falta o link do edital na situação "${exam.status}"`);
    }
    if (!isNoticePublished(exam.status) && exam.notice_url !== null) {
      report(file, 'notice_url', `não pode haver link do edital na situação "${exam.status}"`);
    }
    unique(
      file,
      'positions.position',
      exam.positions.map((position) => position.position),
    );
    for (const position of exam.positions) checkPosition(file, exam, position);
  }

  function checkPosition(file: string, exam: ExamEntry, position: ExamPositionEntry) {
    const at = (field: string) => `${position.id}.${field}`;
    if (!positionIds.has(position.position)) {
      report(file, at('position'), `o cargo "${position.position}" não existe`);
    }
    if (position.id !== `${exam.id}__${position.position}`) {
      report(file, at('id'), `deve ser "${exam.id}__${position.position}"`);
    }
    const rubricId = position.essay?.rubric;
    if (rubricId) {
      const rubric = rubrics.get(rubricId);
      if (!rubric) report(file, at('essay.rubric'), `a rubrica "${rubricId}" não existe`);
      else if (rubric.exam_board !== exam.exam_board || rubric.type !== position.essay?.type) {
        report(file, at('essay.rubric'), `a rubrica "${rubric.id}" é de outra banca ou tipo`);
      }
    }
    if (position.incidence && position.incidence_basis) {
      report(file, at('incidence_basis'), 'use a matriz ou a base, nunca as duas');
    }
    if (position.incidence) {
      const given = new Set(Object.keys(position.incidence));
      for (const topic of topicIds) {
        if (!given.has(topic)) report(file, at('incidence'), `falta o assunto "${topic}"`);
      }
      for (const topic of given) {
        if (!topicIds.has(topic)) {
          report(file, at('incidence'), `o assunto "${topic}" não existe`);
        }
      }
    }
    if (position.incidence_basis) checkBasis(file, exam, position, position.incidence_basis.from);
  }

  function checkBasis(file: string, exam: ExamEntry, position: ExamPositionEntry, from: string) {
    const path = `${position.id}.incidence_basis.from`;
    const basis = located.get(from);
    if (from === position.id) report(file, path, 'o cargo não pode ser a própria base');
    else if (!basis) report(file, path, `o cargo "${from}" não existe`);
    else if (!basis.position.incidence) {
      report(file, path, `"${from}" não tem matriz própria (base em cadeia ou programa não lido)`);
    } else if (basis.position.position !== position.position) {
      report(file, path, `"${from}" é de outro cargo`);
    } else if (!basis.exam.courts.some((court) => exam.courts.includes(court))) {
      report(file, path, `"${from}" é de outro tribunal`);
    }
  }

  for (const [examId, legacy] of Object.entries(catalog.legacyExams)) {
    const target = located.get(legacy.exam_position);
    if (target?.exam.id !== examId || !target.position.incidence) {
      report(LEGACY, `${examId}.exam_position`, 'deve ser um cargo do concurso com matriz própria');
    }
  }

  return issues;
}
