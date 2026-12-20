import { motion } from 'framer-motion';
import { AlertCircle, ArrowUpRight, Check, X } from 'lucide-react';
import { ProgressRing } from './ProgressRing';
import { formatSkillName } from '../lib/format';

function getStrengthMeta(score) {
  if (score >= 80) {
    return {
      label: 'Excellent match',
      className:
        'bg-[var(--success-soft)] text-[var(--success)] border border-[var(--success-border)]',
    };
  }
  if (score >= 60) {
    return {
      label: 'Strong match',
      className: 'bg-[var(--accent-soft)] text-[var(--accent-text)] border border-transparent',
    };
  }
  return {
    label: 'Potential match',
    className: 'bg-[var(--warning-soft)] text-[var(--warning)] border border-transparent',
  };
}

export function CareerMatchSection({ matches }) {
  const list = Array.isArray(matches) ? matches : [];

  return (
    <section id="career-matches" aria-labelledby="career-matches-heading" className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
            Skill alignment
          </span>
          <h2
            id="career-matches-heading"
            className="mt-1 font-display text-2xl font-bold text-[var(--ink)]"
          >
            Career Match
          </h2>
        </div>
        <p className="text-sm text-[var(--ink-muted)]">
          Top paths scored against your listed technical skills.
        </p>
      </div>

      {!list.length ? (
        <div className="surface-card rounded-2xl p-6 flex items-center gap-3 text-sm text-[var(--ink-muted)]">
          <AlertCircle className="h-5 w-5 text-[var(--warning)] shrink-0" />
          Career match details are unavailable. Analyze your profile again.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {list.map((match, idx) => {
            const hasScore = Number.isFinite(match.match_percentage);
            const score = hasScore ? Math.max(0, Math.min(match.match_percentage, 100)) : 0;
            const strength = hasScore ? getStrengthMeta(score) : null;
            const matchedSkills = Array.isArray(match.matched_skills) ? match.matched_skills : null;
            const missingSkills = Array.isArray(match.missing_skills) ? match.missing_skills : null;
            const courses = Array.isArray(match.recommended_courses)
              ? match.recommended_courses
              : [];

            return (
              <motion.article
                key={match.career_role || idx}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.3,
                  delay: Math.min(idx * 0.05, 0.2),
                  ease: [0.22, 1, 0.36, 1],
                }}
                className="career-match-card surface-card flex flex-col rounded-2xl p-5 sm:p-6 transition-all hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-faint)]">
                      Path #{idx + 1}
                    </span>
                    <h3 className="mt-1 font-display text-lg font-bold text-[var(--ink)] leading-snug">
                      {match.career_role}
                    </h3>
                  </div>
                  {strength && (
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${strength.className}`}
                    >
                      {strength.label}
                    </span>
                  )}
                </div>

                {/* Gauge + Counts */}
                <div className="mt-5 flex items-center gap-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
                  {hasScore ? (
                    <ProgressRing value={score} label="Match" size={96} strokeWidth={7} />
                  ) : (
                    <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-full border border-dashed border-[var(--border-strong)] text-center text-[11px] text-[var(--ink-muted)] px-2">
                      Unavailable
                    </div>
                  )}

                  <dl className="flex-1 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--ink-muted)]">Required skills</dt>
                      <dd className="font-mono-num font-semibold text-[var(--ink)]">
                        {match.total_required_skills}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--ink-muted)]">Matched</dt>
                      <dd className="font-mono-num font-semibold text-[var(--success)]">
                        {match.matched_skills_count}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--ink-muted)]">Missing</dt>
                      <dd className="font-mono-num font-semibold text-[var(--danger)]">
                        {match.missing_skills_count}
                      </dd>
                    </div>
                  </dl>
                </div>

                {match.unavailable_reason && (
                  <p className="mt-3 text-xs text-[var(--warning)]">{match.unavailable_reason}</p>
                )}

                {/* Matched Skills */}
                <div className="mt-5 space-y-4 flex-1">
                  <div>
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                      <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                      Matched Skills ({match.matched_skills_count})
                    </h4>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {matchedSkills === null ? (
                        <span className="text-xs text-[var(--ink-muted)]">
                          Skill names unavailable. Analyze your profile again.
                        </span>
                      ) : matchedSkills.length ? (
                        matchedSkills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center rounded-md border border-[var(--success-border)] bg-[var(--success-soft)] px-2 py-0.5 text-xs font-medium text-[var(--success)]"
                          >
                            {formatSkillName(skill)}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[var(--ink-faint)]">None yet</span>
                      )}
                    </div>
                  </div>

                  {/* Missing Skills */}
                  <div>
                    <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--ink-secondary)]">
                      <X className="h-3.5 w-3.5 text-[var(--danger)]" />
                      Missing Skills ({match.missing_skills_count})
                    </h4>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {missingSkills === null ? (
                        <span className="text-xs text-[var(--ink-muted)]">
                          Skill names unavailable. Analyze your profile again.
                        </span>
                      ) : missingSkills.length ? (
                        missingSkills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center rounded-md border border-[var(--danger-border)] bg-[var(--danger-soft)] px-2 py-0.5 text-xs font-medium text-[var(--danger)]"
                          >
                            {formatSkillName(skill)}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-[var(--success)]">
                          All required skills covered!
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Relevant learning resources when missing skills */}
                {Array.isArray(missingSkills) && missingSkills.length > 0 && (
                  <div className="mt-5 border-t border-[var(--border-subtle)] pt-4 space-y-2.5">
                    <h4 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
                      Relevant Learning Resources
                    </h4>
                    {courses.length ? (
                      <ul className="space-y-1 text-xs text-[var(--ink-secondary)]">
                        {courses.slice(0, 3).map((course) => (
                          <li key={course} className="flex items-start gap-1.5">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[var(--accent)]" />
                            <span>{course}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-[var(--ink-muted)]">
                        See the recommended courses below.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <a
                        href="#recommended-courses"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        All courses
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                      <a
                        href="#learning-roadmap"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                      >
                        Beginner roadmap
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                )}
              </motion.article>
            );
          })}
        </div>
      )}
    </section>
  );
}

