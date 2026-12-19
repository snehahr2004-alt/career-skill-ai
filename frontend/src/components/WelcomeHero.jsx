import { motion } from 'framer-motion';
import { ArrowRight, CheckCircle2, FileUp, Sparkles } from 'lucide-react';

export function WelcomeHero({ analysis, profileName, learningProgress, progressError }) {
  const hasAnalysis = Boolean(analysis);
  const skills =
    analysis && Array.isArray(analysis.existing_skills)
      ? analysis.existing_skills.filter((s) => typeof s === 'string' && s.trim())
      : [];
  const tasks =
    learningProgress && Array.isArray(learningProgress.tasks) ? learningProgress.tasks : [];
  const completedTasks = tasks.filter((t) => t.completed === true).length;
  const percentage = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0;

  const stateBadge = !hasAnalysis
    ? { label: 'AWAITING PROFILE', dot: 'bg-amber-400' }
    : progressError
      ? { label: 'PROGRESS UNAVAILABLE', dot: 'bg-rose-400' }
      : { label: 'PROFILE LOADED', dot: 'bg-emerald-400' };

  return (
    <motion.section
      id="welcome"
      aria-labelledby="welcome-heading"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
      className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(310px,0.75fr)] items-stretch"
    >
      {/* Editorial Hero Copy */}
      <div className="surface-card relative overflow-hidden rounded-2xl p-6 sm:p-8 flex flex-col justify-between">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1 font-mono-num text-[11px] font-medium tracking-[0.06em] text-[var(--ink-secondary)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
            <span>AI CAREER CONSOLE</span>
            <span className="text-[var(--ink-faint)]">//</span>
            <span>PROFILE-BASED GUIDANCE</span>
          </div>

          <h1
            id="welcome-heading"
            className="mt-5 font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-extrabold tracking-[-0.03em] leading-[1.08] text-[var(--ink)]"
          >
            {hasAnalysis
              ? `Welcome back, ${profileName || analysis.name}.`
              : 'Build Skills. Discover Your Career.'}
          </h1>

          <p className="mt-4 max-w-2xl text-[15px] sm:text-base leading-relaxed text-[var(--ink-muted)]">
            {hasAnalysis
              ? 'Your next career step is ready. Explore your calibrated matches, close skill gaps through your roadmap, and act on live job listings.'
              : 'Turn your experience into a clearer next step. Get career analysis, skill-gap insights, a practical learning roadmap, and live job opportunities shaped around your profile.'}
          </p>
        </div>

        <div className="mt-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            {hasAnalysis ? (
              <a href="#learning-dashboard" className="btn-primary">
                Explore Dashboard
                <ArrowRight className="h-4 w-4" />
              </a>
            ) : (
              <a href="#profile-builder" className="btn-primary">
                Get Started
                <ArrowRight className="h-4 w-4" />
              </a>
            )}
            <a
              href={hasAnalysis ? '#career-matches' : '#profile-builder'}
              className="btn-secondary"
            >
              Explore Career Paths
            </a>
            <a href="#resume-upload-heading" className="btn-ghost">
              <FileUp className="h-4 w-4" />
              Upload Resume
            </a>
          </div>

          <div
            className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-[var(--border-subtle)] pt-4 text-xs font-medium text-[var(--ink-muted)]"
            aria-label="Platform capabilities"
          >
            {[
              'Profile-based career matches',
              'Track real study sessions',
              'Live India job listings',
            ].map((item) => (
              <span key={item} className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Calibrated Status Console */}
      <div
        id="welcome-terminal"
        aria-label="Live career and roadmap status"
        className="flex flex-col overflow-hidden rounded-2xl border border-slate-800/80 shadow-[var(--shadow-md)]"
        style={{ backgroundColor: 'var(--bg-terminal)' }}
      >
        <div
          className="flex items-center justify-between border-b border-slate-800/90 px-4 py-3"
          style={{ backgroundColor: 'var(--bg-terminal-header)' }}
        >
          <span className="font-mono-num text-[11px] font-medium tracking-[0.06em] text-slate-300">
            <span className="text-sky-400 mr-1.5">&gt;_</span>
            CAREERSKILL / STATUS
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/70 px-2.5 py-0.5 font-mono-num text-[10px] font-semibold tracking-[0.06em] text-slate-200 border border-slate-700/70">
            <span className={`h-1.5 w-1.5 rounded-full ${stateBadge.dot}`} />
            {stateBadge.label}
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-between p-5 font-mono-num text-xs">
          <div className="space-y-4">
            <p className="text-slate-400">
              <span className="text-sky-400 mr-1.5">$</span>
              careerskill --overview
            </p>

            <div className="rounded-xl border border-slate-800 bg-slate-900/55 p-3.5">
              <span className="block text-[10px] tracking-[0.09em] text-slate-400">
                PROFILE SKILLS
              </span>
              <strong className="mt-1.5 block text-[13px] font-medium text-slate-100 leading-snug">
                {!hasAnalysis
                  ? 'Not loaded'
                  : skills.length
                    ? `${skills.slice(0, 3).join(' · ')}${
                        skills.length > 3 ? ` +${skills.length - 3}` : ''
                      }`
                    : 'No recognized skills yet'}
              </strong>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/55 p-3.5">
              <span className="block text-[10px] tracking-[0.09em] text-slate-400">
                ROADMAP TASKS
              </span>
              <strong className="mt-1.5 block text-[13px] font-medium text-slate-100">
                {!hasAnalysis
                  ? 'Awaiting analysis'
                  : progressError
                    ? 'Unable to load saved progress'
                    : tasks.length
                      ? `${completedTasks} / ${tasks.length} complete`
                      : 'No roadmap tasks available'}
              </strong>

              {hasAnalysis && !progressError && tasks.length > 0 && (
                <div className="mt-3 space-y-1.5">
                  <div
                    role="progressbar"
                    aria-label="Career roadmap progress"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={percentage}
                    className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                  >
                    <motion.div
                      initial={{ scaleX: 0 }}
                      animate={{ scaleX: percentage / 100 }}
                      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                      style={{ transformOrigin: 'left' }}
                      className="h-full w-full rounded-full bg-sky-400"
                    />
                  </div>
                  <span className="block text-[11px] text-sky-300">
                    {percentage}% roadmap progress
                  </span>
                </div>
              )}
            </div>
          </div>

          <p className="mt-5 border-t border-slate-800/80 pt-3.5 text-[11px] leading-relaxed text-slate-400 font-sans">
            {progressError ||
              (hasAnalysis
                ? "Skills and completion status reflect this profile's saved data."
                : 'Analyze your profile to load saved skills and roadmap progress.')}
          </p>
        </div>
      </div>
    </motion.section>
  );
}

