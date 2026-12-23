/* eslint-disable @typescript-eslint/no-explicit-any */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { OFFICIAL_PRODUCTS_CURRICULUM } from "./playbooks-curriculum.data";

// ============================================================================
// TYPES
// ============================================================================

export interface AssignablePerson {
  email: string;
  name: string;
  toolbox_agent_id: string | null;
  agent_id: string | null;
  headshot_url: string | null;
  source: "toolbox" | "portal" | "staff";
}

export interface QuizQuestionInput {
  id?: string;
  question_text: string;
  question_type: "multiple_choice" | "true_false";
  options: string[];
  correct_option_index: number;
  explanation?: string | null;
  sort_order?: number;
}

export interface PlaybookQuizRecord {
  id: string;
  category_id: string | null;
  product_name: string;
  section_name: string;
  playbook_id: string | null;
  title: string;
  description: string | null;
  passing_score: number;
  required_to_advance: boolean;
  allow_retakes: boolean;
  published: boolean;
  sort_order: number;
  questions: Array<{
    id: string;
    quiz_id: string;
    question_text: string;
    question_type: "multiple_choice" | "true_false";
    options: string[];
    correct_option_index: number;
    explanation: string | null;
    sort_order: number;
  }>;
  created_at: string;
  updated_at: string;
}

export interface LearnerQuizSummary {
  id: string;
  title: string;
  description: string | null;
  product_name: string;
  section_name: string;
  passing_score: number;
  required_to_advance: boolean;
  allow_retakes: boolean;
  question_count: number;
  attempts_count: number;
  best_score: number | null;
  passed: boolean;
  last_attempt_at: string | null;
}

export interface LearnerLessonSummary {
  id: string;
  title: string;
  slug: string;
  summary: string | null;
  section_name: string;
  sort_order: number;
  video_url: string | null;
  estimated_minutes: number;
  status: "not_started" | "in_progress" | "completed";
  completed_at: string | null;
  last_viewed_at: string | null;
}

export interface LearnerCourseSummary {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  cover_image_url: string | null;
  sort_order: number;
  total_lessons: number;
  completed_lessons: number;
  in_progress_lessons: number;
  percent_complete: number;
  total_quizzes: number;
  passed_quizzes: number;
  is_assigned: boolean;
  assignment_id: string | null;
  due_date: string | null;
  assignment_notes: string | null;
  next_lesson_slug: string | null;
  next_lesson_title: string | null;
  sections: Array<{
    name: string;
    lessons: LearnerLessonSummary[];
    quizzes: LearnerQuizSummary[];
  }>;
}

export interface AdminAssignmentProgressRow {
  assignment_id: string;
  agent_email: string;
  agent_name: string;
  assignment_type: "course" | "lesson";
  category_id: string | null;
  product_name: string;
  playbook_id: string | null;
  playbook_title: string | null;
  required: boolean;
  due_date: string | null;
  notes: string | null;
  assigned_by: string | null;
  assigned_at: string;
  completed_at: string | null;
  total_lessons: number;
  completed_lessons: number;
  in_progress_lessons: number;
  percent_complete: number;
  current_lesson_title: string | null;
  current_lesson_slug: string | null;
  last_active_at: string | null;
  quizzes_total: number;
  quizzes_passed: number;
  is_overdue: boolean;
  status_label: "completed" | "in_progress" | "not_started" | "overdue";
  lesson_breakdown: Array<{
    id: string;
    title: string;
    section: string;
    status: "not_started" | "in_progress" | "completed";
    completed_at: string | null;
    last_viewed_at: string | null;
  }>;
  quiz_breakdown: Array<{
    id: string;
    title: string;
    section_name: string;
    passing_score: number;
    best_score: number | null;
    attempts_count: number;
    passed: boolean;
  }>;
}

export interface AiPlaybookAnswer {
  answer_markdown: string;
  key_takeaways: string[];
  suggested_followups: string[];
  sources: Array<{
    id: string;
    title: string;
    slug: string;
    course: string;
    section: string;
    summary: string | null;
  }>;
  model: string;
}

// ============================================================================
// HELPERS
// ============================================================================

async function getAdminSb() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function extractAnthropicKey(): string {
  return (
    process.env.ANTHROPIC_API_KEY ||
    process.env.CLAUDE_API_KEY ||
    process.env.ANTHROPIC_KEY ||
    ""
  ).trim();
}

// ============================================================================
// 1. ONE-CLICK OFFICIAL CURRICULUM SEED (IF EMPTY)
// ============================================================================

export const seedOfficialCurriculumIfEmptyFn = createServerFn({ method: "POST" })
  .inputValidator((data: { force?: boolean } = {}) => data)
  .handler(async ({ data }) => {
    const sb = await getAdminSb();

    const { count: existingCount } = await sb
      .from("playbooks")
      .select("id", { count: "exact", head: true });

    if (!data?.force && (existingCount ?? 0) > 0) {
      return { seeded: false, existing: existingCount };
    }

    let coursesUpserted = 0;
    let lessonsUpserted = 0;

    for (const prod of OFFICIAL_PRODUCTS_CURRICULUM) {
      const { data: catRow, error: catErr } = await sb
        .from("playbook_categories")
        .upsert(
          {
            name: prod.name,
            slug: prod.slug,
            description: prod.description,
            cover_image_url: prod.coverImageUrl,
            sort_order: prod.sortOrder,
            published: true,
          },
          { onConflict: "name" },
        )
        .select("id")
        .single();

      if (catErr) throw new Error(`Failed seeding course ${prod.name}: ${catErr.message}`);
      coursesUpserted++;

      for (const sec of prod.sections) {
        for (const lesson of sec.lessons) {
          const sourceRef = lesson.sourceRef || `official://${prod.slug}/${lesson.slug}`;
          const lessonPayload = {
            title: lesson.title,
            slug: lesson.slug,
            category: prod.name,
            category_id: catRow.id,
            subcategory: sec.name,
            sort_order: lesson.sortOrder,
            summary: lesson.summary,
            content: lesson.content,
            video_url: lesson.videoUrl || null,
            tags: lesson.tags,
            owner: lesson.owner || "Matt Smith",
            status: lesson.status || "published",
            source: "ghl_import",
            source_ref: sourceRef,
            last_reviewed_at: new Date().toISOString(),
          };

          const { data: existingLesson } = await sb
            .from("playbooks")
            .select("id")
            .eq("source_ref", sourceRef)
            .maybeSingle();

          const { error: lErr } = existingLesson?.id
            ? await sb.from("playbooks").update(lessonPayload).eq("id", existingLesson.id)
            : await sb.from("playbooks").insert(lessonPayload);

          if (!lErr) lessonsUpserted++;
        }
      }
    }

    return { seeded: true, coursesUpserted, lessonsUpserted };
  });

// ============================================================================
// 2. LESSON RICH METADATA UPDATE (VIDEO URL, MINUTES, ATTACHMENTS)
// ============================================================================

export const updateLessonRichFieldsFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        playbookId: z.string().uuid(),
        videoUrl: z.string().nullable().optional(),
        estimatedMinutes: z.number().int().min(1).max(300).optional(),
        attachments: z
          .array(
            z.object({
              name: z.string().min(1),
              url: z.string().url(),
              type: z.string().optional(),
            }),
          )
          .optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const patch: Record<string, unknown> = {};
    if (data.videoUrl !== undefined) patch.video_url = data.videoUrl?.trim() || null;
    if (data.estimatedMinutes !== undefined) patch.estimated_minutes = data.estimatedMinutes;
    if (data.attachments !== undefined) patch.attachments = data.attachments;

    const { error } = await sb.from("playbooks").update(patch).eq("id", data.playbookId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

// ============================================================================
// 3. ASSIGNABLE PEOPLE DIRECTORY (ALL 68 HUB AGENTS + PORTAL + STAFF)
// ============================================================================

export const listAssignablePeopleFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<AssignablePerson[]> => {
    const sb = await getAdminSb();

    const [toolboxRes, sellerRes, profileRes] = await Promise.all([
      sb
        .from("toolbox_agents")
        .select("id, name, email, headshot_url, active")
        .eq("active", true)
        .order("name", { ascending: true }),
      sb.from("seller_proceeds_accounts").select("id, full_name, email"),
      sb.from("profiles").select("id, first_name, last_name, email"),
    ]);

    const byEmail = new Map<string, AssignablePerson>();

    for (const t of toolboxRes.data || []) {
      const em = normalizeEmail(t.email || "");
      if (!em) continue;
      byEmail.set(em, {
        email: em,
        name: t.name || em,
        toolbox_agent_id: t.id,
        agent_id: null,
        headshot_url: t.headshot_url || null,
        source: "toolbox",
      });
    }

    for (const s of sellerRes.data || []) {
      const em = normalizeEmail(s.email || "");
      if (!em) continue;
      const existing = byEmail.get(em);
      if (existing) {
        existing.agent_id = s.id;
      } else {
        byEmail.set(em, {
          email: em,
          name: s.full_name || em,
          toolbox_agent_id: null,
          agent_id: s.id,
          headshot_url: null,
          source: "portal",
        });
      }
    }

    for (const p of profileRes.data || []) {
      const em = normalizeEmail(p.email || "");
      if (!em || byEmail.has(em)) continue;
      const fullName = [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
      byEmail.set(em, {
        email: em,
        name: fullName || em,
        toolbox_agent_id: null,
        agent_id: null,
        headshot_url: null,
        source: "staff",
      });
    }

    return Array.from(byEmail.values()).sort((a, b) => a.name.localeCompare(b.name));
  },
);

// ============================================================================
// 4. PER-PERSON ASSIGNMENTS & ADMIN PROGRESS TRACKER
// ============================================================================

export const assignToPeopleFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        people: z
          .array(
            z.object({
              email: z.string().email(),
              name: z.string().min(1),
              toolbox_agent_id: z.string().uuid().nullable().optional(),
              agent_id: z.string().uuid().nullable().optional(),
            }),
          )
          .min(1),
        categoryId: z.string().uuid().nullable().optional(),
        productName: z.string().nullable().optional(),
        playbookId: z.string().uuid().nullable().optional(),
        dueDate: z.string().nullable().optional(),
        required: z.boolean().optional(),
        notes: z.string().nullable().optional(),
        assignedBy: z.string().optional(),
      })
      .refine((v) => Boolean(v.categoryId || v.playbookId), {
        message: "Select either a course or a specific playbook to assign.",
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    let created = 0;

    for (const person of data.people) {
      const email = normalizeEmail(person.email);

      // Check existing assignment to upsert cleanly with partial unique indexes
      let existingQuery = sb
        .from("playbook_person_assignments")
        .select("id")
        .ilike("agent_email", email);

      if (data.categoryId) {
        existingQuery = existingQuery.eq("category_id", data.categoryId);
      } else if (data.playbookId) {
        existingQuery = existingQuery.eq("playbook_id", data.playbookId);
      }

      const { data: existing } = await existingQuery.maybeSingle();

      const payload = {
        agent_email: email,
        agent_name: person.name,
        toolbox_agent_id: person.toolbox_agent_id || null,
        agent_id: person.agent_id || null,
        category_id: data.categoryId || null,
        product_name: data.productName || null,
        playbook_id: data.playbookId || null,
        required: data.required ?? true,
        due_date: data.dueDate || null,
        notes: data.notes?.trim() || null,
        assigned_by: data.assignedBy || "Admin",
      };

      if (existing?.id) {
        const { error } = await sb
          .from("playbook_person_assignments")
          .update(payload)
          .eq("id", existing.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await sb.from("playbook_person_assignments").insert(payload);
        if (error) throw new Error(error.message);
      }
      created++;
    }

    return { ok: true, assigned_count: created };
  });

export const removePersonAssignmentFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ assignmentId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const { error } = await sb
      .from("playbook_person_assignments")
      .delete()
      .eq("id", data.assignmentId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const listAllAssignmentsWithProgressFn = createServerFn({ method: "GET" }).handler(
  async (): Promise<{
    rows: AdminAssignmentProgressRow[];
    summary: {
      total: number;
      completed: number;
      in_progress: number;
      not_started: number;
      overdue: number;
      avg_completion_percent: number;
    };
  }> => {
    const sb = await getAdminSb();

    const [assignRes, catsRes, playbooksRes, progressRes, quizzesRes, attemptsRes] =
      await Promise.all([
        sb
          .from("playbook_person_assignments")
          .select("*")
          .order("assigned_at", { ascending: false }),
        sb.from("playbook_categories").select("id, name, slug"),
        sb
          .from("playbooks")
          .select("id, title, slug, category, category_id, subcategory, sort_order, status")
          .eq("status", "published")
          .order("sort_order", { ascending: true }),
        sb.from("playbook_lesson_progress").select("*"),
        sb.from("playbook_quizzes").select("id, category_id, product_name, section_name, title, passing_score, published").eq("published", true),
        sb.from("playbook_quiz_attempts").select("quiz_id, agent_email, score_percent, passed, completed_at"),
      ]);

    const catsById = new Map<string, any>();
    for (const c of catsRes.data || []) catsById.set(c.id, c);

    const playbooks = (playbooksRes.data || []) as any[];
    const playbooksById = new Map<string, any>();
    for (const p of playbooks) playbooksById.set(p.id, p);

    // Index progress by `${email}|${playbook_id}`
    const progMap = new Map<string, any>();
    for (const pr of progressRes.data || []) {
      progMap.set(`${normalizeEmail(pr.agent_email)}|${pr.playbook_id}`, pr);
    }

    // Index attempts by `${email}|${quiz_id}`
    const attemptsMap = new Map<string, any[]>();
    for (const att of attemptsRes.data || []) {
      const k = `${normalizeEmail(att.agent_email)}|${att.quiz_id}`;
      const list = attemptsMap.get(k) || [];
      list.push(att);
      attemptsMap.set(k, list);
    }

    const quizzes = (quizzesRes.data || []) as any[];
    const todayIso = new Date().toISOString().slice(0, 10);

    const rows: AdminAssignmentProgressRow[] = [];

    for (const a of assignRes.data || []) {
      const email = normalizeEmail(a.agent_email);
      const isCourse = Boolean(a.category_id);
      const cat = a.category_id ? catsById.get(a.category_id) : null;
      const productName = cat?.name || a.product_name || "Unassigned Course";

      let targetLessons: any[] = [];
      let targetQuizzes: any[] = [];

      if (isCourse) {
        targetLessons = playbooks
          .filter((p) => p.category_id === a.category_id || p.category === productName)
          .sort((x, y) => {
            const secCmp = String(x.subcategory || "").localeCompare(String(y.subcategory || ""));
            return secCmp !== 0 ? secCmp : (x.sort_order || 0) - (y.sort_order || 0);
          });
        targetQuizzes = quizzes.filter(
          (q) => q.category_id === a.category_id || q.product_name === productName,
        );
      } else if (a.playbook_id) {
        const single = playbooksById.get(a.playbook_id);
        if (single) targetLessons = [single];
      }

      let completedLessons = 0;
      let inProgressLessons = 0;
      let lastActiveAt: string | null = null;
      let lastViewedInProgress: any = null;
      let firstNotCompleted: any = null;

      const lessonBreakdown = targetLessons.map((l) => {
        const pr = progMap.get(`${email}|${l.id}`);
        const st: "not_started" | "in_progress" | "completed" = pr?.status || "not_started";
        if (st === "completed") completedLessons++;
        if (st === "in_progress") {
          inProgressLessons++;
          if (
            !lastViewedInProgress ||
            String(pr?.last_viewed_at || "") > String(lastViewedInProgress.last_viewed_at || "")
          ) {
            lastViewedInProgress = { lesson: l, last_viewed_at: pr?.last_viewed_at };
          }
        }
        if (st !== "completed" && !firstNotCompleted) {
          firstNotCompleted = l;
        }
        if (pr?.last_viewed_at && (!lastActiveAt || pr.last_viewed_at > lastActiveAt)) {
          lastActiveAt = pr.last_viewed_at;
        }
        return {
          id: l.id,
          title: l.title,
          section: l.subcategory || "General",
          status: st,
          completed_at: pr?.completed_at || null,
          last_viewed_at: pr?.last_viewed_at || null,
        };
      });

      let quizzesPassed = 0;
      const quizBreakdown = targetQuizzes.map((q) => {
        const list = attemptsMap.get(`${email}|${q.id}`) || [];
        const bestScore = list.length
          ? Math.max(...list.map((x: any) => Number(x.score_percent || 0)))
          : null;
        const passed = list.some((x: any) => Boolean(x.passed));
        if (passed) quizzesPassed++;
        for (const att of list) {
          if (att.completed_at && (!lastActiveAt || att.completed_at > lastActiveAt)) {
            lastActiveAt = att.completed_at;
          }
        }
        return {
          id: q.id,
          title: q.title,
          section_name: q.section_name,
          passing_score: q.passing_score,
          best_score: bestScore,
          attempts_count: list.length,
          passed,
        };
      });

      const totalLessons = targetLessons.length;
      const percentComplete =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      const isCompleted =
        totalLessons > 0 &&
        completedLessons === totalLessons &&
        (targetQuizzes.length === 0 || quizzesPassed === targetQuizzes.length);

      const isOverdue = Boolean(a.due_date && a.due_date < todayIso && !isCompleted);

      const statusLabel: "completed" | "in_progress" | "not_started" | "overdue" = isCompleted
        ? "completed"
        : isOverdue
          ? "overdue"
          : completedLessons > 0 || inProgressLessons > 0 || quizzesPassed > 0
            ? "in_progress"
            : "not_started";

      const currentLesson = isCompleted
        ? null
        : lastViewedInProgress?.lesson || firstNotCompleted || null;

      rows.push({
        assignment_id: a.id,
        agent_email: email,
        agent_name: a.agent_name,
        assignment_type: isCourse ? "course" : "lesson",
        category_id: a.category_id,
        product_name: isCourse ? productName : targetLessons[0]?.category || productName,
        playbook_id: a.playbook_id,
        playbook_title: isCourse ? null : targetLessons[0]?.title || null,
        required: Boolean(a.required),
        due_date: a.due_date,
        notes: a.notes,
        assigned_by: a.assigned_by,
        assigned_at: a.assigned_at,
        completed_at: a.completed_at,
        total_lessons: totalLessons,
        completed_lessons: completedLessons,
        in_progress_lessons: inProgressLessons,
        percent_complete: percentComplete,
        current_lesson_title: currentLesson?.title || null,
        current_lesson_slug: currentLesson?.slug || null,
        last_active_at: lastActiveAt,
        quizzes_total: targetQuizzes.length,
        quizzes_passed: quizzesPassed,
        is_overdue: isOverdue,
        status_label: statusLabel,
        lesson_breakdown: lessonBreakdown,
        quiz_breakdown: quizBreakdown,
      });
    }

    const total = rows.length;
    const completed = rows.filter((r) => r.status_label === "completed").length;
    const overdue = rows.filter((r) => r.status_label === "overdue").length;
    const in_progress = rows.filter((r) => r.status_label === "in_progress").length;
    const not_started = rows.filter((r) => r.status_label === "not_started").length;
    const avg_completion_percent =
      total > 0 ? Math.round(rows.reduce((acc, r) => acc + r.percent_complete, 0) / total) : 0;

    return {
      rows,
      summary: { total, completed, in_progress, not_started, overdue, avg_completion_percent },
    };
  },
);

// ============================================================================
// 5. QUIZZES CRUD + GRADING
// ============================================================================

export const listQuizzesForCourseFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        productName: z.string().optional(),
        categoryId: z.string().uuid().optional(),
      })
      .parse(data || {}),
  )
  .handler(async ({ data }): Promise<PlaybookQuizRecord[]> => {
    const sb = await getAdminSb();
    let q = sb.from("playbook_quizzes").select("*").order("sort_order", { ascending: true });
    if (data.categoryId) {
      q = q.eq("category_id", data.categoryId);
    } else if (data.productName) {
      q = q.eq("product_name", data.productName);
    }

    const { data: quizzes, error } = await q;
    if (error) throw new Error(error.message);
    if (!quizzes || quizzes.length === 0) return [];

    const quizIds = quizzes.map((x: any) => x.id);
    const { data: questions, error: qErr } = await sb
      .from("playbook_quiz_questions")
      .select("*")
      .in("quiz_id", quizIds)
      .order("sort_order", { ascending: true });
    if (qErr) throw new Error(qErr.message);

    const byQuiz = new Map<string, any[]>();
    for (const qu of questions || []) {
      const list = byQuiz.get(qu.quiz_id) || [];
      list.push({
        ...qu,
        options: Array.isArray(qu.options) ? qu.options : [],
      });
      byQuiz.set(qu.quiz_id, list);
    }

    return quizzes.map((quiz: any) => ({
      ...quiz,
      questions: byQuiz.get(quiz.id) || [],
    }));
  });

export const upsertQuizWithQuestionsFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().optional(),
        categoryId: z.string().uuid().nullable().optional(),
        productName: z.string().min(1),
        sectionName: z.string().min(1),
        playbookId: z.string().uuid().nullable().optional(),
        title: z.string().min(1),
        description: z.string().nullable().optional(),
        passingScore: z.number().int().min(0).max(100).default(80),
        requiredToAdvance: z.boolean().default(false),
        allowRetakes: z.boolean().default(true),
        published: z.boolean().default(true),
        questions: z
          .array(
            z.object({
              question_text: z.string().min(1),
              question_type: z.enum(["multiple_choice", "true_false"]).default("multiple_choice"),
              options: z.array(z.string().min(1)).min(2),
              correct_option_index: z.number().int().min(0),
              explanation: z.string().nullable().optional(),
            }),
          )
          .min(1, "Add at least one quiz question"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();

    let quizId = data.id;
    const quizPayload = {
      category_id: data.categoryId || null,
      product_name: data.productName,
      section_name: data.sectionName,
      playbook_id: data.playbookId || null,
      title: data.title.trim(),
      description: data.description?.trim() || null,
      passing_score: data.passingScore,
      required_to_advance: data.requiredToAdvance,
      allow_retakes: data.allowRetakes,
      published: data.published,
      updated_at: new Date().toISOString(),
    };

    if (quizId) {
      const { error } = await sb.from("playbook_quizzes").update(quizPayload).eq("id", quizId);
      if (error) throw new Error(error.message);
      await sb.from("playbook_quiz_questions").delete().eq("quiz_id", quizId);
    } else {
      const { data: inserted, error } = await sb
        .from("playbook_quizzes")
        .insert(quizPayload)
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      quizId = inserted.id;
    }

    const questionRows = data.questions.map((q, idx) => ({
      quiz_id: quizId,
      question_text: q.question_text.trim(),
      question_type: q.question_type,
      options: q.options.map((o) => o.trim()),
      correct_option_index: Math.min(q.correct_option_index, q.options.length - 1),
      explanation: q.explanation?.trim() || null,
      sort_order: idx + 1,
    }));

    const { error: qErr } = await sb.from("playbook_quiz_questions").insert(questionRows);
    if (qErr) throw new Error(qErr.message);

    return { ok: true, id: quizId };
  });

export const deleteQuizFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => z.object({ quizId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const { error } = await sb.from("playbook_quizzes").delete().eq("id", data.quizId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getQuizForLearnerFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        quizId: z.string().uuid(),
        agentEmail: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const { data: quiz, error } = await sb
      .from("playbook_quizzes")
      .select("*")
      .eq("id", data.quizId)
      .single();
    if (error || !quiz) throw new Error("Quiz not found");

    const { data: questions } = await sb
      .from("playbook_quiz_questions")
      .select("id, question_text, question_type, options, sort_order")
      .eq("quiz_id", data.quizId)
      .order("sort_order", { ascending: true });

    let attempts: any[] = [];
    if (data.agentEmail) {
      const { data: attRows } = await sb
        .from("playbook_quiz_attempts")
        .select("id, score_percent, correct_count, total_questions, passed, completed_at")
        .eq("quiz_id", data.quizId)
        .ilike("agent_email", normalizeEmail(data.agentEmail))
        .order("completed_at", { ascending: false })
        .limit(10);
      attempts = attRows || [];
    }

    return {
      quiz,
      questions: (questions || []).map((q: any) => ({
        ...q,
        options: Array.isArray(q.options) ? q.options : [],
      })),
      attempts,
      best_score: attempts.length
        ? Math.max(...attempts.map((a) => Number(a.score_percent || 0)))
        : null,
      passed: attempts.some((a) => Boolean(a.passed)),
    };
  });

export const submitQuizAttemptFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        quizId: z.string().uuid(),
        agentEmail: z.string().email(),
        agentName: z.string().optional(),
        agentId: z.string().uuid().nullable().optional(),
        answers: z.record(z.string(), z.number().int().min(0)),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const { data: quiz, error } = await sb
      .from("playbook_quizzes")
      .select("*")
      .eq("id", data.quizId)
      .single();
    if (error || !quiz) throw new Error("Quiz not found");

    const { data: questions, error: qErr } = await sb
      .from("playbook_quiz_questions")
      .select("*")
      .eq("quiz_id", data.quizId)
      .order("sort_order", { ascending: true });
    if (qErr) throw new Error(qErr.message);

    const qList = questions || [];
    let correctCount = 0;

    const review = qList.map((q: any) => {
      const selected = data.answers[q.id];
      const isCorrect = selected === q.correct_option_index;
      if (isCorrect) correctCount++;
      return {
        question_id: q.id,
        question_text: q.question_text,
        options: Array.isArray(q.options) ? q.options : [],
        selected_index: selected ?? null,
        correct_index: q.correct_option_index,
        is_correct: isCorrect,
        explanation: q.explanation || null,
      };
    });

    const totalQuestions = qList.length;
    const scorePercent =
      totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 100;
    const passed = scorePercent >= Number(quiz.passing_score ?? 80);

    const { error: insErr } = await sb.from("playbook_quiz_attempts").insert({
      quiz_id: data.quizId,
      agent_email: normalizeEmail(data.agentEmail),
      agent_name: data.agentName || null,
      agent_id: data.agentId || null,
      score_percent: scorePercent,
      correct_count: correctCount,
      total_questions: totalQuestions,
      passed,
      answers: data.answers,
    });
    if (insErr) throw new Error(insErr.message);

    return {
      score_percent: scorePercent,
      correct_count: correctCount,
      total_questions: totalQuestions,
      passing_score: quiz.passing_score,
      passed,
      review,
    };
  });

// ============================================================================
// 6. LEARNER PORTAL: COURSE CATALOG, PROGRESS & LESSON PLAYER
// ============================================================================

export const recordLessonViewFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        playbookId: z.string().uuid(),
        agentEmail: z.string().email(),
        agentName: z.string().optional(),
        agentId: z.string().uuid().nullable().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const email = normalizeEmail(data.agentEmail);
    const nowIso = new Date().toISOString();

    const { data: existing } = await sb
      .from("playbook_lesson_progress")
      .select("id, status")
      .eq("playbook_id", data.playbookId)
      .ilike("agent_email", email)
      .maybeSingle();

    if (existing?.id) {
      await sb
        .from("playbook_lesson_progress")
        .update({
          last_viewed_at: nowIso,
          agent_name: data.agentName || undefined,
          agent_id: data.agentId || undefined,
        })
        .eq("id", existing.id);
    } else {
      await sb.from("playbook_lesson_progress").insert({
        playbook_id: data.playbookId,
        agent_email: email,
        agent_name: data.agentName || null,
        agent_id: data.agentId || null,
        status: "in_progress",
        started_at: nowIso,
        last_viewed_at: nowIso,
      });
    }

    return { ok: true };
  });

export const completeLessonFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        playbookId: z.string().uuid(),
        agentEmail: z.string().email(),
        agentName: z.string().optional(),
        agentId: z.string().uuid().nullable().optional(),
        completed: z.boolean().default(true),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const email = normalizeEmail(data.agentEmail);
    const nowIso = new Date().toISOString();
    const nextStatus = data.completed ? "completed" : "in_progress";

    await sb.from("playbook_lesson_progress").upsert(
      {
        playbook_id: data.playbookId,
        agent_email: email,
        agent_name: data.agentName || null,
        agent_id: data.agentId || null,
        status: nextStatus,
        completed_at: data.completed ? nowIso : null,
        last_viewed_at: nowIso,
      },
      { onConflict: "playbook_id,agent_email" },
    );

    // Also mirror into playbook_acknowledgments when agent has a seller_proceeds_accounts ID
    if (data.completed && data.agentId) {
      await sb
        .from("playbook_acknowledgments")
        .upsert(
          {
            playbook_id: data.playbookId,
            agent_id: data.agentId,
            acknowledged_at: nowIso,
            version_acknowledged: 1,
          },
          { onConflict: "playbook_id,agent_id" },
        )
        .catch(() => {});
    }

    return { ok: true, status: nextStatus, completed_at: data.completed ? nowIso : null };
  });

export const getAgentCoursesDashboardFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        agentEmail: z.string().optional(),
      })
      .parse(data || {}),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const email = data.agentEmail ? normalizeEmail(data.agentEmail) : "";

    const [catsRes, playbooksRes, quizzesRes, questionsRes, progressRes, attemptsRes, assignRes] =
      await Promise.all([
        sb
          .from("playbook_categories")
          .select("*")
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        sb
          .from("playbooks")
          .select(
            "id, title, slug, category, category_id, subcategory, sort_order, summary, tags, owner, status, video_url, estimated_minutes, updated_at, last_reviewed_at",
          )
          .eq("status", "published")
          .order("sort_order", { ascending: true }),
        sb.from("playbook_quizzes").select("*").eq("published", true).order("sort_order", { ascending: true }),
        sb.from("playbook_quiz_questions").select("id, quiz_id"),
        email
          ? sb.from("playbook_lesson_progress").select("*").ilike("agent_email", email)
          : Promise.resolve({ data: [] }),
        email
          ? sb.from("playbook_quiz_attempts").select("*").ilike("agent_email", email)
          : Promise.resolve({ data: [] }),
        email
          ? sb.from("playbook_person_assignments").select("*").ilike("agent_email", email)
          : Promise.resolve({ data: [] }),
      ]);

    const progByPlaybook = new Map<string, any>();
    for (const pr of progressRes.data || []) progByPlaybook.set(pr.playbook_id, pr);

    const qCountByQuiz = new Map<string, number>();
    for (const qu of questionsRes.data || []) {
      qCountByQuiz.set(qu.quiz_id, (qCountByQuiz.get(qu.quiz_id) || 0) + 1);
    }

    const attemptsByQuiz = new Map<string, any[]>();
    for (const att of attemptsRes.data || []) {
      const list = attemptsByQuiz.get(att.quiz_id) || [];
      list.push(att);
      attemptsByQuiz.set(att.quiz_id, list);
    }

    const assignByCat = new Map<string, any>();
    const assignByPlaybook = new Map<string, any>();
    for (const a of assignRes.data || []) {
      if (a.category_id) assignByCat.set(a.category_id, a);
      if (a.playbook_id) assignByPlaybook.set(a.playbook_id, a);
    }

    const allPlaybooks = (playbooksRes.data || []) as any[];
    const allQuizzes = (quizzesRes.data || []) as any[];

    const courses: LearnerCourseSummary[] = [];

    for (const cat of catsRes.data || []) {
      if (cat.published === false) continue;

      const catLessons = allPlaybooks.filter(
        (p) => p.category_id === cat.id || p.category === cat.name,
      );
      const catQuizzes = allQuizzes.filter(
        (q) => q.category_id === cat.id || q.product_name === cat.name,
      );

      // Group lessons by section (subcategory)
      const sectionNames = new Set<string>();
      for (const l of catLessons) sectionNames.add(l.subcategory || "01 Lessons");
      for (const q of catQuizzes) sectionNames.add(q.section_name || "01 Lessons");

      const sortedSectionNames = Array.from(sectionNames).sort((a, b) => a.localeCompare(b));

      let completedLessons = 0;
      let inProgressLessons = 0;
      let passedQuizzes = 0;
      let nextLessonSlug: string | null = null;
      let nextLessonTitle: string | null = null;

      const sections = sortedSectionNames.map((secName) => {
        const secLessons: LearnerLessonSummary[] = catLessons
          .filter((l) => (l.subcategory || "01 Lessons") === secName)
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((l) => {
            const pr = progByPlaybook.get(l.id);
            const st: "not_started" | "in_progress" | "completed" = pr?.status || "not_started";
            if (st === "completed") completedLessons++;
            if (st === "in_progress") inProgressLessons++;
            if (st !== "completed" && !nextLessonSlug) {
              nextLessonSlug = l.slug || l.id;
              nextLessonTitle = l.title;
            }
            return {
              id: l.id,
              title: l.title,
              slug: l.slug || l.id,
              summary: l.summary,
              section_name: secName,
              sort_order: l.sort_order || 0,
              video_url: l.video_url || null,
              estimated_minutes: l.estimated_minutes || 5,
              status: st,
              completed_at: pr?.completed_at || null,
              last_viewed_at: pr?.last_viewed_at || null,
            };
          });

        const secQuizzes: LearnerQuizSummary[] = catQuizzes
          .filter((q) => (q.section_name || "01 Lessons") === secName)
          .map((q) => {
            const atts = attemptsByQuiz.get(q.id) || [];
            const best = atts.length
              ? Math.max(...atts.map((a: any) => Number(a.score_percent || 0)))
              : null;
            const passed = atts.some((a: any) => Boolean(a.passed));
            if (passed) passedQuizzes++;
            return {
              id: q.id,
              title: q.title,
              description: q.description,
              product_name: q.product_name,
              section_name: secName,
              passing_score: q.passing_score,
              required_to_advance: Boolean(q.required_to_advance),
              allow_retakes: Boolean(q.allow_retakes),
              question_count: qCountByQuiz.get(q.id) || 0,
              attempts_count: atts.length,
              best_score: best,
              passed,
              last_attempt_at: atts[0]?.completed_at || null,
            };
          });

        return { name: secName, lessons: secLessons, quizzes: secQuizzes };
      });

      const totalLessons = catLessons.length;
      if (!nextLessonSlug && totalLessons > 0) {
        const first = sections[0]?.lessons[0];
        if (first) {
          nextLessonSlug = first.slug;
          nextLessonTitle = first.title;
        }
      }

      const assignment = assignByCat.get(cat.id) || null;
      const percentComplete =
        totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;

      courses.push({
        id: cat.id,
        name: cat.name,
        slug: cat.slug || slugify(cat.name),
        description: cat.description,
        cover_image_url: cat.cover_image_url,
        sort_order: cat.sort_order || 0,
        total_lessons: totalLessons,
        completed_lessons: completedLessons,
        in_progress_lessons: inProgressLessons,
        percent_complete: percentComplete,
        total_quizzes: catQuizzes.length,
        passed_quizzes: passedQuizzes,
        is_assigned: Boolean(assignment),
        assignment_id: assignment?.id || null,
        due_date: assignment?.due_date || null,
        assignment_notes: assignment?.notes || null,
        next_lesson_slug: nextLessonSlug,
        next_lesson_title: nextLessonTitle,
        sections,
      });
    }

    // Standalone assigned lessons (if an admin assigned a single playbook instead of a whole course)
    const assignedLessons = Array.from(assignByPlaybook.values())
      .map((a) => {
        const pb = allPlaybooks.find((p) => p.id === a.playbook_id);
        if (!pb) return null;
        const pr = progByPlaybook.get(pb.id);
        return {
          assignment_id: a.id,
          id: pb.id,
          title: pb.title,
          slug: pb.slug || pb.id,
          course: pb.category,
          section: pb.subcategory || "General",
          due_date: a.due_date,
          notes: a.notes,
          status: (pr?.status || "not_started") as "not_started" | "in_progress" | "completed",
        };
      })
      .filter(Boolean);

    const assignedCourses = courses.filter((c) => c.is_assigned);
    const totalCompletedLessons = courses.reduce((acc, c) => acc + c.completed_lessons, 0);
    const totalPassedQuizzes = courses.reduce((acc, c) => acc + c.passed_quizzes, 0);

    return {
      courses,
      assignedCourses,
      assignedLessons,
      overallStats: {
        total_courses: courses.length,
        assigned_count: assignedCourses.length + assignedLessons.length,
        completed_lessons: totalCompletedLessons,
        passed_quizzes: totalPassedQuizzes,
      },
    };
  });

export const getAgentLessonPlayerFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        slug: z.string().min(1),
        agentEmail: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const sb = await getAdminSb();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      data.slug,
    );

    const { data: lesson, error } = await sb
      .from("playbooks")
      .select("*")
      .eq(isUuid ? "id" : "slug", data.slug)
      .maybeSingle();

    if (error || !lesson) throw new Error("Lesson not found");

    const dashboard = await getAgentCoursesDashboardFn({
      data: { agentEmail: data.agentEmail },
    });

    const course =
      dashboard.courses.find(
        (c) => c.id === lesson.category_id || c.name === lesson.category,
      ) || null;

    // Flatten ordered lessons in this course for Prev / Next navigation
    const flatLessons: LearnerLessonSummary[] = [];
    let sectionQuiz: LearnerQuizSummary | null = null;

    if (course) {
      for (const sec of course.sections) {
        for (let i = 0; i < sec.lessons.length; i++) {
          flatLessons.push(sec.lessons[i]);
          if (
            sec.lessons[i].id === lesson.id &&
            i === sec.lessons.length - 1 &&
            sec.quizzes.length > 0
          ) {
            sectionQuiz = sec.quizzes[0];
          }
        }
      }
    }

    const idx = flatLessons.findIndex((l) => l.id === lesson.id);
    const prevLesson = idx > 0 ? flatLessons[idx - 1] : null;
    const nextLesson = idx >= 0 && idx < flatLessons.length - 1 ? flatLessons[idx + 1] : null;
    const currentProgress = idx >= 0 ? flatLessons[idx] : null;

    return {
      lesson: {
        id: lesson.id,
        title: lesson.title,
        slug: lesson.slug || lesson.id,
        category: lesson.category,
        subcategory: lesson.subcategory || "01 Lessons",
        summary: lesson.summary,
        content: lesson.content,
        video_url: lesson.video_url || null,
        estimated_minutes: lesson.estimated_minutes || 5,
        attachments: Array.isArray(lesson.attachments) ? lesson.attachments : [],
        tags: Array.isArray(lesson.tags) ? lesson.tags : [],
        owner: lesson.owner || "Matt Smith",
        last_reviewed_at: lesson.last_reviewed_at,
        status: currentProgress?.status || "not_started",
        completed_at: currentProgress?.completed_at || null,
      },
      course,
      prevLesson,
      nextLesson,
      sectionQuiz,
    };
  });

// ============================================================================
// 7. CLAUDE AI PLAYBOOKS & COURSES KNOWLEDGE ASSISTANT ("ASK THE PLAYBOOKS")
// ============================================================================

const AI_ANSWER_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer_markdown", "key_takeaways", "cited_slugs", "suggested_followups"],
  properties: {
    answer_markdown: {
      type: "string",
      description: "Clear, practical markdown answer grounded strictly in the MSREG playbooks.",
    },
    key_takeaways: {
      type: "array",
      items: { type: "string" },
      description: "2 to 4 concise bullet takeaways.",
    },
    cited_slugs: {
      type: "array",
      items: { type: "string" },
      description: "Exact slug strings of the playbooks/lessons referenced in the answer.",
    },
    suggested_followups: {
      type: "array",
      items: { type: "string" },
      description: "2 to 3 helpful follow-up questions the agent might ask next.",
    },
  },
};

function scorePlaybookRelevance(pb: any, question: string): number {
  const qLower = question.toLowerCase().trim();
  const qNorm = qLower.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const stopWords = new Set([
    "what", "is", "our", "the", "a", "an", "how", "do", "i", "we", "to", "for",
    "in", "on", "of", "and", "or", "can", "you", "tell", "me", "about", "where",
    "when", "with", "my", "are", "does", "there",
  ]);
  const tokens = qNorm
    .split(" ")
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  const title = String(pb.title || "").toLowerCase();
  const summary = String(pb.summary || "").toLowerCase();
  const category = String(pb.category || "").toLowerCase();
  const sub = String(pb.subcategory || "").toLowerCase();
  const tags = Array.isArray(pb.tags) ? pb.tags.join(" ").toLowerCase() : "";
  const content = String(pb.content || "").toLowerCase();

  let score = 0;
  if (qNorm.length >= 4) {
    if (title.includes(qNorm)) score += 50;
    if (content.includes(qNorm)) score += 35;
    if (summary.includes(qNorm)) score += 30;
  }

  // Bigram phrase matches (e.g. "10 day", "day blitz", "open house", "listing agreement")
  for (let i = 0; i < tokens.length - 1; i++) {
    const bigram = `${tokens[i]} ${tokens[i + 1]}`;
    if (title.includes(bigram)) score += 28;
    if (content.includes(bigram)) score += 18;
    if (summary.includes(bigram)) score += 16;
  }

  for (const tok of tokens) {
    if (title.includes(tok)) score += 14;
    if (tags.includes(tok)) score += 12;
    if (category.includes(tok) || sub.includes(tok)) score += 10;
    if (summary.includes(tok)) score += 8;
    if (content.includes(tok)) {
      const hits = content.split(tok).length - 1;
      score += Math.min(hits * 3, 15);
    }
  }

  return score;
}

export const askPlaybooksAiFn = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) =>
    z
      .object({
        question: z.string().min(2).max(1000),
        history: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string(),
            }),
          )
          .max(10)
          .optional(),
        agentEmail: z.string().optional(),
        agentName: z.string().optional(),
      })
      .parse(data),
  )
  .handler(async ({ data }): Promise<AiPlaybookAnswer> => {
    const apiKey = extractAnthropicKey();
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY is not configured on the server.");
    }

    const sb = await getAdminSb();
    const { data: allPublished, error } = await sb
      .from("playbooks")
      .select("id, title, slug, category, subcategory, summary, content, tags, owner, updated_at")
      .eq("status", "published")
      .order("category", { ascending: true })
      .order("sort_order", { ascending: true });

    if (error) throw new Error(error.message);

    const playbooks = (allPublished || []) as any[];
    if (playbooks.length === 0) {
      return {
        answer_markdown:
          "There are no published playbooks or courses in the library yet. Once an admin publishes courses in **Playbooks Manager**, I'll be able to read and answer questions from all of them.",
        key_takeaways: ["No published courses found yet"],
        suggested_followups: [],
        sources: [],
        model: "none",
      };
    }

    // Rank playbooks against question + recent user history
    const queryCombined = [
      ...(data.history || []).filter((h) => h.role === "user").slice(-2).map((h) => h.content),
      data.question,
    ].join(" ");

    const scored = playbooks
      .map((pb) => ({ pb, score: scorePlaybookRelevance(pb, queryCombined) }))
      .sort((a, b) => b.score - a.score);

    // Send top 12 relevant full playbooks (capped at ~55k chars to stay fast & crisp)
    const topMatches = scored.slice(0, 12);
    let contextBudget = 55000;
    const contextChunks: string[] = [];
    const includedPlaybooks: any[] = [];

    for (const { pb } of topMatches) {
      const slug = pb.slug || pb.id;
      const chunk = `=== PLAYBOOK ===
slug: ${slug}
course: ${pb.category}
section: ${pb.subcategory || "General"}
title: ${pb.title}
tags: ${(pb.tags || []).join(", ")}
summary: ${pb.summary || ""}
content:
${pb.content || ""}
=== END PLAYBOOK ===`;
      if (contextBudget - chunk.length < 0 && includedPlaybooks.length >= 4) break;
      contextChunks.push(chunk);
      includedPlaybooks.push(pb);
      contextBudget -= chunk.length;
    }

    const catalogIndex = playbooks
      .map((p) => `- [${p.category} > ${p.subcategory || "General"}] ${p.title} (slug: ${p.slug || p.id})`)
      .join("\n");

    const systemPrompt = `You are the MSREG Playbooks & Course Assistant for Matt Smith Real Estate Group agents and staff.
Answer the agent's question clearly, practically, and concisely using ONLY the MSREG Playbooks & Courses provided below.

RULES:
1. Ground every single step, script, policy, or number in the provided playbook content. Never invent MSREG policies or numbers that aren't in the playbooks.
2. If the exact phrase the agent asked about (for example "10 day blitz") is not in the library, say clearly that it isn't documented yet, and immediately point them to the closest related MSREG playbook that DOES exist (e.g. "5-Day Prep & Sign Blitz" if present) so they still get immediate value.
3. Structure your answer cleanly with bold headers, numbered steps, or bullet lists so a busy real estate agent can scan it in 10 seconds on their phone.
4. Put the exact \`slug\` values of every playbook you drew from into \`cited_slugs\`.
5. Provide 2-3 helpful follow-up questions in \`suggested_followups\`.

FULL CATALOG INDEX (all published lessons):
${catalogIndex}

RELEVANT PLAYBOOK FULL TEXT:
${contextChunks.join("\n\n")}`;

    const messages = [
      ...(data.history || []).map((m) => ({ role: m.role, content: m.content })),
      { role: "user" as const, content: data.question },
    ];

    const model = process.env.PLAYBOOKS_CLAUDE_MODEL || "claude-sonnet-5-5";
    const supportsTemp = !/claude-[a-z]+-5(?:[.-]|$)/i.test(model);

    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        ...(supportsTemp ? { temperature: 0.1 } : {}),
        max_tokens: 1400,
        system: systemPrompt,
        output_config: {
          format: {
            type: "json_schema",
            schema: AI_ANSWER_SCHEMA,
          },
        },
        messages,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Claude API error (${res.status}): ${errText.slice(0, 200)}`);
    }

    const raw = (await res.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    const textBlock = (raw.content || []).find((b) => b.type === "text" && b.text);
    if (!textBlock?.text) throw new Error("Empty response from AI assistant");

    const parsed = JSON.parse(textBlock.text) as {
      answer_markdown: string;
      key_takeaways: string[];
      cited_slugs: string[];
      suggested_followups: string[];
    };

    const bySlug = new Map<string, any>();
    for (const p of playbooks) {
      if (p.slug) bySlug.set(p.slug, p);
      bySlug.set(p.id, p);
    }

    const sources = (parsed.cited_slugs || [])
      .map((s) => bySlug.get(s))
      .filter(Boolean)
      .map((p) => ({
        id: p.id,
        title: p.title,
        slug: p.slug || p.id,
        course: p.category,
        section: p.subcategory || "General",
        summary: p.summary,
      }));

    // Log query for admin visibility (best-effort)
    await sb
      .from("playbook_ai_queries")
      .insert({
        agent_email: data.agentEmail ? normalizeEmail(data.agentEmail) : null,
        agent_name: data.agentName || null,
        question: data.question,
        answer_summary: (parsed.key_takeaways?.[0] || parsed.answer_markdown).slice(0, 300),
        matched_playbook_ids: sources.map((s) => s.id),
      })
      .catch(() => {});

    return {
      answer_markdown: parsed.answer_markdown,
      key_takeaways: parsed.key_takeaways || [],
      suggested_followups: parsed.suggested_followups || [],
      sources,
      model,
    };
  });

export const listAiQueriesFn = createServerFn({ method: "GET" }).handler(async () => {
  const sb = await getAdminSb();
  const { data, error } = await sb
    .from("playbook_ai_queries")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(40);
  if (error) throw new Error(error.message);
  return data || [];
});
