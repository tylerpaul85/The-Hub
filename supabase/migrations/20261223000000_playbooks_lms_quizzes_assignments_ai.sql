-- ==============================================================================
-- PLAYBOOKS & COURSE CATALOG LMS UPGRADE
-- Migration: 20261223000000_playbooks_lms_quizzes_assignments_ai.sql
-- ==============================================================================
-- Adds:
--   1. Rich lesson fields (video_url, estimated_minutes, attachments, FTS search_vector)
--   2. Per-person Course & Playbook assignments (playbook_person_assignments)
--   3. Per-lesson progress tracking (playbook_lesson_progress)
--   4. Section & lesson quizzes (playbook_quizzes, playbook_quiz_questions, playbook_quiz_attempts)
--   5. AI Q&A query log (playbook_ai_queries) for search/knowledge gap insights
--   6. Supabase Storage bucket 'playbooks' for lesson attachments & cover images
-- ==============================================================================

-- 1. Enhance playbook_categories & playbooks
ALTER TABLE public.playbook_categories
  ADD COLUMN IF NOT EXISTS published boolean NOT NULL DEFAULT true;

ALTER TABLE public.playbooks
  ADD COLUMN IF NOT EXISTS video_url text,
  ADD COLUMN IF NOT EXISTS estimated_minutes integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Full-text search column for fast keyword + AI retrieval
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'playbooks' AND column_name = 'search_vector'
  ) THEN
    ALTER TABLE public.playbooks
      ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('english', coalesce(title, '')), 'A') ||
        setweight(to_tsvector('english', coalesce(category, '') || ' ' || coalesce(subcategory, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(summary, '')), 'B') ||
        setweight(to_tsvector('english', coalesce(content, '')), 'C')
      ) STORED;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_playbooks_search_vector
  ON public.playbooks USING GIN (search_vector);

-- 2. Per-Person Course & Playbook Assignments
-- Uses canonical @mattsmithrealestategroup.com email so admins can assign any of the
-- 68 hub agents even before the agent's first portal login.
CREATE TABLE IF NOT EXISTS public.playbook_person_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_email text NOT NULL,
  agent_name text NOT NULL,
  toolbox_agent_id uuid REFERENCES public.toolbox_agents(id) ON DELETE SET NULL,
  agent_id uuid REFERENCES public.seller_proceeds_accounts(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.playbook_categories(id) ON DELETE CASCADE,
  product_name text,
  playbook_id uuid REFERENCES public.playbooks(id) ON DELETE CASCADE,
  required boolean NOT NULL DEFAULT true,
  due_date date,
  notes text,
  assigned_by text,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CHECK (category_id IS NOT NULL OR playbook_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_person_assignments_course_unique
  ON public.playbook_person_assignments (lower(agent_email), category_id)
  WHERE category_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_person_assignments_lesson_unique
  ON public.playbook_person_assignments (lower(agent_email), playbook_id)
  WHERE playbook_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_person_assignments_email
  ON public.playbook_person_assignments (lower(agent_email));

CREATE INDEX IF NOT EXISTS idx_person_assignments_category
  ON public.playbook_person_assignments (category_id);

-- 3. Per-Lesson Progress Tracking
CREATE TABLE IF NOT EXISTS public.playbook_lesson_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  playbook_id uuid NOT NULL REFERENCES public.playbooks(id) ON DELETE CASCADE,
  agent_email text NOT NULL,
  agent_name text,
  agent_id uuid REFERENCES public.seller_proceeds_accounts(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('not_started', 'in_progress', 'completed')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  last_viewed_at timestamptz NOT NULL DEFAULT now(),
  time_spent_seconds integer NOT NULL DEFAULT 0,
  version_completed integer NOT NULL DEFAULT 1,
  UNIQUE (playbook_id, agent_email)
);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_email
  ON public.playbook_lesson_progress (lower(agent_email));

CREATE INDEX IF NOT EXISTS idx_lesson_progress_playbook
  ON public.playbook_lesson_progress (playbook_id);

CREATE INDEX IF NOT EXISTS idx_lesson_progress_status
  ON public.playbook_lesson_progress (status);

-- 4. Section & Lesson Quizzes
CREATE TABLE IF NOT EXISTS public.playbook_quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES public.playbook_categories(id) ON DELETE CASCADE,
  product_name text NOT NULL,
  section_name text NOT NULL,
  playbook_id uuid REFERENCES public.playbooks(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  passing_score integer NOT NULL DEFAULT 80 CHECK (passing_score BETWEEN 0 AND 100),
  required_to_advance boolean NOT NULL DEFAULT false,
  allow_retakes boolean NOT NULL DEFAULT true,
  published boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_playbook_quizzes_product_section
  ON public.playbook_quizzes (product_name, section_name);

CREATE INDEX IF NOT EXISTS idx_playbook_quizzes_category
  ON public.playbook_quizzes (category_id);

CREATE TABLE IF NOT EXISTS public.playbook_quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.playbook_quizzes(id) ON DELETE CASCADE,
  question_text text NOT NULL,
  question_type text NOT NULL DEFAULT 'multiple_choice' CHECK (question_type IN ('multiple_choice', 'true_false')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_option_index integer NOT NULL DEFAULT 0,
  explanation text,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_questions_quiz
  ON public.playbook_quiz_questions (quiz_id, sort_order);

CREATE TABLE IF NOT EXISTS public.playbook_quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.playbook_quizzes(id) ON DELETE CASCADE,
  agent_email text NOT NULL,
  agent_name text,
  agent_id uuid REFERENCES public.seller_proceeds_accounts(id) ON DELETE SET NULL,
  score_percent integer NOT NULL CHECK (score_percent BETWEEN 0 AND 100),
  correct_count integer NOT NULL DEFAULT 0,
  total_questions integer NOT NULL DEFAULT 0,
  passed boolean NOT NULL DEFAULT false,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  completed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_quiz_email
  ON public.playbook_quiz_attempts (quiz_id, lower(agent_email), completed_at DESC);

CREATE INDEX IF NOT EXISTS idx_quiz_attempts_email
  ON public.playbook_quiz_attempts (lower(agent_email));

-- 5. AI Knowledge Query Log (helps leadership spot what agents search most)
CREATE TABLE IF NOT EXISTS public.playbook_ai_queries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_email text,
  agent_name text,
  question text NOT NULL,
  answer_summary text,
  matched_playbook_ids uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_playbook_ai_queries_created
  ON public.playbook_ai_queries (created_at DESC);

-- 6. Enable RLS + Policies on new tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'playbook_person_assignments',
    'playbook_lesson_progress',
    'playbook_quizzes',
    'playbook_quiz_questions',
    'playbook_quiz_attempts',
    'playbook_ai_queries'
  ]
  LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated, anon;', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS "Service role full access %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Service role full access %s" ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "Admins full access %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Admins full access %s" ON public.%I FOR ALL TO authenticated ' ||
      'USING (public.has_role(auth.uid(), ''admin'')) WITH CHECK (public.has_role(auth.uid(), ''admin''));',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Read policies for quizzes & questions (published quizzes readable by agents)
DROP POLICY IF EXISTS "Agents read published quizzes" ON public.playbook_quizzes;
CREATE POLICY "Agents read published quizzes"
  ON public.playbook_quizzes FOR SELECT TO authenticated, anon
  USING (published = true);

DROP POLICY IF EXISTS "Agents read published quiz questions" ON public.playbook_quiz_questions;
CREATE POLICY "Agents read published quiz questions"
  ON public.playbook_quiz_questions FOR SELECT TO authenticated, anon
  USING (
    EXISTS (
      SELECT 1 FROM public.playbook_quizzes q
      WHERE q.id = quiz_id AND q.published = true
    )
  );

-- 7. Ensure 'playbooks' storage bucket exists for images/covers/attachments
INSERT INTO storage.buckets (id, name, public)
VALUES ('playbooks', 'playbooks', true)
ON CONFLICT (id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
