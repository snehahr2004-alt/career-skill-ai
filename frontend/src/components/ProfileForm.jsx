import { ArrowRight, Loader2 } from 'lucide-react';

export function ProfileForm({
  profile,
  onChange,
  onSubmit,
  isSubmitting,
  submitLabel,
  interestsRef,
}) {
  const handleField = (field) => (event) => {
    onChange((prev) => ({ ...prev, [field]: event.target.value }));
  };

  return (
    <form
      id="career-form"
      aria-labelledby="profile-builder-heading"
      onSubmit={onSubmit}
      className="surface-card rounded-2xl p-6 sm:p-7"
    >
      <div id="profile-builder" className="border-b border-[var(--border-subtle)] pb-4">
        <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
          Profile builder
        </span>
        <h2
          id="profile-builder-heading"
          className="mt-1 font-display text-xl sm:text-2xl font-bold text-[var(--ink)]"
        >
          Create your student profile
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          These details power your career matches, skill-gap breakdown, roadmap, and live job
          search.
        </p>
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Full Name <span className="text-[var(--danger)]">*</span>
          </span>
          <input
            id="name"
            name="name"
            type="text"
            required
            placeholder="Enter your name"
            className="control-input"
            value={profile.name}
            onChange={handleField('name')}
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Education <span className="text-[var(--danger)]">*</span>
          </span>
          <input
            id="education"
            name="education"
            type="text"
            list="education-options"
            required
            placeholder="Example: Engineering, Degree, Diploma"
            className="control-input"
            value={profile.education}
            onChange={handleField('education')}
          />
          <datalist id="education-options">
            <option value="Engineering" />
            <option value="Degree" />
            <option value="Diploma" />
            <option value="Other" />
          </datalist>
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Skills <span className="text-[var(--danger)]">*</span>
          </span>
          <input
            id="skills"
            name="skills"
            type="text"
            required
            placeholder="Example: Python, Java, HTML, SQL"
            className="control-input"
            value={profile.skills}
            onChange={handleField('skills')}
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Interests <span className="text-[var(--danger)]">*</span>
          </span>
          <input
            ref={interestsRef}
            id="interests"
            name="interests"
            type="text"
            required
            placeholder="Example: AI, Web Development, Data"
            className="control-input"
            value={profile.interests}
            onChange={handleField('interests')}
          />
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Projects <span className="text-[var(--ink-faint)] font-normal">(optional)</span>
          </span>
          <textarea
            id="projects"
            name="projects"
            rows={3}
            placeholder="Add projects, one per line"
            className="control-input resize-y"
            value={profile.projects}
            onChange={handleField('projects')}
          />
        </label>

        <label className="block space-y-1.5 sm:col-span-2">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Certifications{' '}
            <span className="text-[var(--ink-faint)] font-normal">(optional)</span>
          </span>
          <textarea
            id="certifications"
            name="certifications"
            rows={2}
            placeholder="Add certifications, one per line"
            className="control-input resize-y"
            value={profile.certifications}
            onChange={handleField('certifications')}
          />
        </label>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[var(--ink-muted)]">
          Saved to your local SQLite profile for seamless tracking across sessions.
        </p>
        <button type="submit" disabled={isSubmitting} className="btn-primary px-6 py-2.5">
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              {submitLabel || 'Building your plan…'}
            </>
          ) : (
            <>
              {submitLabel || 'Generate my career plan'}
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </button>
      </div>
    </form>
  );
}

