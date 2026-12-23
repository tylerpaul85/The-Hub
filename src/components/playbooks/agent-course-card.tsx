import { useState } from "react";
import { BookOpen, Award, Layers, ArrowRight, CheckCircle2, Clock } from "lucide-react";
import type { AgentCourseCard } from "@/lib/playbooks.functions";
import { Badge } from "@/components/ui/badge";

interface AgentCourseCardComponentProps {
  course: AgentCourseCard;
  onSelect: (course: AgentCourseCard) => void;
}

export function AgentCourseCardComponent({
  course,
  onSelect,
}: AgentCourseCardComponentProps) {
  const [imageError, setImageError] = useState(false);

  const isCompleted = course.progress_percent === 100 && course.lessons_count > 0;
  const inProgress = course.progress_percent > 0 && course.progress_percent < 100;

  return (
    <div
      onClick={() => onSelect(course)}
      className="group relative flex flex-col rounded-lg border border-border bg-surface-1 overflow-hidden hover:border-text-muted transition-colors duration-150 cursor-pointer"
    >
      {/* 16:9 Aspect Ratio Cover Image Container */}
      <div className="relative aspect-video w-full overflow-hidden bg-surface-2">
        {!imageError && course.cover_image_url ? (
          <img
            src={course.cover_image_url}
            alt={course.name}
            onError={() => setImageError(true)}
            className="h-full w-full object-cover transition-transform duration-150"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center p-6 bg-surface-1 text-center">
            <BookOpen className="h-10 w-10 text-muted-foreground mb-2 transition-transform" />
            <span className="text-xs font-semibold text-muted-foreground">
              {course.name}
            </span>
          </div>
        )}

        {/* Ambient Dark Gradient Overlays */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent pointer-events-none" />

        {/* Top Badges */}
        <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
          <Badge
            variant="outline"
            className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${
              isCompleted
                ? "bg-success-subtle text-success border-success-line"
                : inProgress
                ? "bg-warning-subtle text-warning border-warning-line"
                : "bg-surface-1 text-foreground border-border"
            }`}
          >
            {isCompleted ? (
              <span className="flex items-center gap-1">
                <CheckCircle2 className="h-2.5 w-2.5 text-success" /> Completed
              </span>
            ) : inProgress ? (
              <span className="flex items-center gap-1">
                <Clock className="h-2.5 w-2.5 text-warning" /> In progress ({course.progress_percent}%)
              </span>
            ) : (
              <span>Assigned</span>
            )}
          </Badge>

          <span className="text-xs font-semibold text-white/80 bg-black/60 px-2 py-0.5 rounded-md border border-border">
            {course.lessons_count} Lessons
          </span>
        </div>

        {/* Bottom Banner Title Overlay */}
        <div className="absolute bottom-3 left-4 right-4">
          <h3 className="text-base font-semibold text-white group-hover:text-accent transition-colors leading-snug">
            {course.name}
          </h3>
        </div>
      </div>

      {/* Card Body */}
      <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
        {/* Description & Modules info */}
        <div className="space-y-2.5">
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {course.description || "Official team standards, daily workflows, scripts, and video modules."}
          </p>

          <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1">
            <span className="flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-muted-foreground" />
              <span>{course.sections_count} {course.sections_count === 1 ? "Module" : "Modules"}</span>
            </span>
            <span className="text-border">·</span>
            <span className="flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Certification SOP</span>
            </span>
          </div>
        </div>

        {/* Progress Bar & CTA */}
        <div className="space-y-3 pt-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {course.completed_lessons_count} of {course.lessons_count} read
              </span>
              <span className="font-semibold text-accent">{course.progress_percent}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-surface-2 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${course.progress_percent}%` }}
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs font-semibold text-accent group-hover:underline flex items-center gap-1">
              {course.completed_lessons_count > 0 ? "Continue reading" : "Open playbook"}
            </span>
            <div className="h-7 w-7 rounded-full bg-surface-2 text-muted-foreground flex items-center justify-center group-hover:bg-primary group-hover:text-foreground transition-colors duration-150">
              <ArrowRight className="h-3.5 w-3.5 transition-transform" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
