-- Catalog of courts, exams and positions with per-position incidence; user targets (SPEC-008, ADR-015, ADR-016).
-- Expansion only: new types, tables and columns, and dropped not nulls. The legacy exams columns, incidences and
-- v_topic_priority stay until the contraction that follows SPEC-009.
create type court_sphere     as enum ('federal', 'state');
create type justice_branch   as enum ('superior', 'federal', 'labor', 'electoral', 'military', 'state');
create type macro_region     as enum ('north', 'northeast', 'midwest', 'southeast', 'south');
create type position_level   as enum ('technician', 'analyst');
create type specialty_family as enum ('development', 'infrastructure', 'data', 'security', 'general_it');
-- Checks compare exam_status by order, so a new label must be added in its place in the sequence.
create type exam_status      as enum ('expected', 'authorized', 'board_defined', 'notice_published', 'exam_taken',
                                      'result_published');
create type exam_shift       as enum ('morning', 'afternoon', 'evening', 'full_day');
create type incidence_basis  as enum ('own_notice', 'previous_notice');

create table courts (
  id              text primary key,
  acronym         text not null unique,
  name            text not null unique,
  sphere          court_sphere not null,
  branch          justice_branch not null,
  judicial_region smallint check (judicial_region > 0),
  macro_region    macro_region,
  seat_state      char(2) not null,
  seat_city       text not null,
  states          char(2)[] not null default '{}',
  national        boolean not null default false,
  verified_at     date not null,
  source_url      text,
  -- National courts list no states; every other court lists at least one.
  constraint courts_national_xor_states check (national = (cardinality(states) = 0))
);

create table positions (
  id        text primary key,
  level     position_level not null,
  specialty text not null,
  family    specialty_family not null,
  unique (level, specialty)
);

-- status is null only between this migration and the seed that fills it; the contraction makes it not null.
alter table exams
  add column status      exam_status,
  add column notice_url  text,
  add column source_url  text,
  add column verified_at date,
  add column revision    smallint not null default 1 check (revision >= 1),
  alter column exam_board_id drop not null,
  alter column year          drop not null,
  alter column court         drop not null,
  alter column position      drop not null,
  alter column duration_min  drop not null,
  alter column objective     drop not null,
  add constraint exams_board_from_board_defined
    check (status is null or status < 'board_defined' or exam_board_id is not null),
  -- A null comparison would let the check pass, so a link without a status is refused explicitly.
  add constraint exams_notice_url_after_notice
    check (notice_url is null or (status is not null and status >= 'notice_published')),
  add constraint exams_year_unless_expected
    check (status is null or status = 'expected' or year is not null);

-- Stable text key, so materials and external maps survive a rename (SPEC-012 D-3). Nullable until the seed fills it.
alter table subtopics
  add column key text check (key ~ '^[a-z0-9_]{1,64}$'),
  add constraint subtopics_topic_id_key_key unique (topic_id, key);

create table exam_courts (
  exam_id  text not null references exams(id) on delete cascade,
  court_id text not null references courts(id) on delete no action,
  primary key (exam_id, court_id)
);
create index idx_exam_courts_court on exam_courts (court_id);

create table exam_positions (
  id             text primary key,
  exam_id        text not null references exams(id) on delete cascade,
  position_id    text not null references positions(id) on delete no action,
  notice_title   text not null,
  initial_salary numeric(10,2) check (initial_salary > 0),
  salary_year    smallint,
  exam_date      date,
  exam_shift     exam_shift,
  duration_min   int check (duration_min > 0),
  objective      jsonb,
  essay          jsonb,
  rubric_id      text references rubrics(id) on delete no action,
  unique (exam_id, position_id),
  constraint exam_positions_salary_with_year check ((initial_salary is null) = (salary_year is null))
);
create index idx_exam_positions_position on exam_positions (position_id);

create table position_incidences (
  exam_position_id       text not null references exam_positions(id) on delete cascade,
  topic_id               text not null references topics(id) on delete cascade,
  value                  numeric(2,1) not null check (value in (0, 0.5, 1)),
  basis                  incidence_basis not null,
  -- No cascade: deleting a source position while another one declares it as basis must fail.
  basis_exam_position_id text references exam_positions(id) on delete no action,
  primary key (exam_position_id, topic_id),
  constraint position_incidences_basis_declared
    check ((basis = 'own_notice') = (basis_exam_position_id is null)),
  constraint position_incidences_basis_not_self
    check (basis_exam_position_id is distinct from exam_position_id)
);
create index idx_position_incidences_topic on position_incidences (topic_id);

-- Reference tables: read-only for authenticated users (ADR-014).
do $$
declare t text;
begin
  foreach t in array array['courts','positions','exam_courts','exam_positions','position_incidences'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy %I on %I for select to authenticated using (true)', 'read_' || t, t);
    execute format('revoke insert, update, delete, truncate on %I from anon, authenticated', t);
  end loop;
end $$;

-- Personal: the exam positions a user studies for. Consumed by SPEC-009.
create table user_targets (
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  exam_position_id    text not null references exam_positions(id) on delete cascade,
  weight              smallint not null default 0 check (weight between 0 and 10),
  enrolled            boolean not null default false,
  estimated_exam_date date,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  primary key (user_id, exam_position_id)
);
create trigger trg_user_targets_updated before update on user_targets
  for each row execute function set_updated_at();
alter table user_targets enable row level security;
create policy owner_user_targets on user_targets for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
-- truncate ignores RLS and comes with the Supabase default privileges.
revoke truncate on user_targets from anon, authenticated;

comment on table courts is
  'Courts of the catalog; a court without any exam row has no known IT notice as of verified_at (SPEC-008).';
comment on table positions is
  'IT positions (level and specialty) shared by the exams; the title in each notice is exam_positions.notice_title '
  '(ADR-016).';
comment on table exam_courts is
  'Courts that take part in an exam: one for most exams, several for a unified one (ADR-015).';
comment on table exam_positions is
  'A position inside an exam: unit of incidence and of user targets (ADR-016).';
comment on table position_incidences is
  'Topic incidence per exam position. previous_notice rows are copies of an own_notice matrix of the same court '
  'and position, declared in basis_exam_position_id (ADR-016); never estimated. No rows = program not read.';
comment on table user_targets is
  'Exam positions the user studies for, with a relative weight 0..10 (share = weight / sum, ADR-015). '
  'Enrollment only after the notice is published, checked by the application (SPEC-009).';
comment on column exams.revision is
  'Bumped by the administrator on every new or amended notice; read by replanning (SPEC-011).';
comment on column subtopics.key is
  'Stable key, unique within the topic; the name may change, the key may not (SPEC-012 D-3).';
