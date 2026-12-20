import { BookOpen, Briefcase, Compass, Sparkles, Target, User } from 'lucide-react';
import { LearningProgressCard } from './LearningProgressCard';
import { formatSkillName } from '../lib/format';

function InfoCard({ id, icon: Icon, title, items, variant = 'list' }) {
  return (
    <article
      id={id}
      className="result-card surface-card flex flex-col rounded-2xl p-5 transition-colors hover:border-[var(--border-strong)]"
    >
      <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] pb-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
          <Icon className="h-4 w-4" />
        </span>
        <h3 className="font-display text-[15px] font-bold text-[var(--ink)]">{title}</h3>
      </div>

      {variant === 'chips' ? (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {items.map((item, idx) => (
            <span
              key={`${item}-${idx}`}
              className="rounded-md border border-[var(--border)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)]"
            >
              {formatSkillName(item) || item}
            </span>
          ))}
        </div>
      ) : (
        <ul className="mt-3.5 space-y-2 text-sm text-[var(--ink-secondary)]">
          {items.map((item, idx) => (
            <li key={`${item}-${idx}`} className="flex items-start gap-2 leading-snug">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]/70" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function SummaryCardsGrid({
  analysis,
  learningProgress,
  progressError,
  onProgressChange,
}) {
  const profileSummary = [
    `Name: ${analysis.name}`,
    `Education: ${analysis.education}`,
    `Skills: ${analysis.skills}`,
    `Interests: ${analysis.interests}`,
  ];
  if (analysis.projects) {
    profileSummary.push(`Projects: ${analysis.projects}`);
  }
  if (analysis.certifications) {
    profileSummary.push(`Certifications: ${analysis.certifications}`);
  }

  return (
    <section aria-label="Career analysis breakdown" className="space-y-5">
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        <InfoCard icon={User} title="Your Profile" items={profileSummary} />
        <InfoCard
          icon={Sparkles}
          title="Existing Skills"
          items={
            analysis.existing_skills?.length
              ? analysis.existing_skills
              : ['No recognized skills yet']
          }
          variant="chips"
        />
        <InfoCard
          icon={Target}
          title="Skills to Improve"
          items={
            analysis.missing_skills?.length
              ? analysis.missing_skills
              : ['No major skill gaps found']
          }
          variant="chips"
        />
        <InfoCard
          icon={Compass}
          title="Recommended Career Paths"
          items={analysis.career_paths || []}
        />
        <InfoCard icon={Briefcase} title="Suitable Job Roles" items={analysis.job_roles || []} />
        <InfoCard
          id="recommended-courses"
          icon={BookOpen}
          title="Recommended Courses"
          items={analysis.recommended_courses || []}
        />
      </div>

      {/* Full-width interactive learning roadmap */}
      <LearningProgressCard
        id="learning-roadmap"
        profileId={analysis.profile_id}
        progressData={learningProgress}
        loadError={progressError}
        onProgressChange={onProgressChange}
      />
    </section>
  );
}

