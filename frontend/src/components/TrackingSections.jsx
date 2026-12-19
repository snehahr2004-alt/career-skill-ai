import { useState } from 'react';
import { Bookmark, CheckCircle2, ExternalLink, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { removeSavedJob } from '../lib/api';

export function TrackingSections({
  profileId,
  applications,
  applicationsLoading,
  applicationsError,
  savedJobs,
  savedJobsLoading,
  savedJobsError,
  onSavedJobsChange,
}) {
  const [removingId, setRemovingId] = useState(null);

  const handleRemove = async (savedJobId) => {
    setRemovingId(savedJobId);
    try {
      const result = await removeSavedJob(profileId, savedJobId);
      toast.success(result.message || 'Saved job removed.');
      onSavedJobsChange();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove saved job.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <section
        id="my-applications"
        aria-labelledby="my-applications-heading"
        className="surface-card rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--success-soft)] text-[var(--success)]">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div>
            <h2
              id="my-applications-heading"
              className="font-display text-lg font-bold text-[var(--ink)]"
            >
              My applications
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {applications.length} saved to this profile
            </p>
          </div>
        </div>

        {applicationsLoading ? (
          <p className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading saved applications…
          </p>
        ) : applicationsError ? (
          <p className="text-xs text-[var(--danger)]">{applicationsError}</p>
        ) : !applications.length ? (
          <p className="text-xs text-[var(--ink-muted)]">
            No applications have been saved to this profile yet.
          </p>
        ) : (
          <div className="space-y-3">
            {applications.map((app) => (
              <article
                key={app.id}
                className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 space-y-1.5"
              >
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {app.job_title}
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">
                  {app.hiring_display} · {app.location} · Saved{' '}
                  {new Date(app.created_at).toLocaleDateString()}
                </p>
                {app.salary && (
                  <p className="font-mono-num text-xs text-[var(--ink-secondary)]">
                    Salary: {app.salary}
                  </p>
                )}
                {app.apply_url && (
                  <a
                    href={app.apply_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] hover:underline"
                  >
                    Continue to employer application
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </article>
            ))}
          </div>
        )}
      </section>

      <section
        id="saved-jobs"
        aria-labelledby="saved-jobs-heading"
        className="surface-card rounded-2xl p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Bookmark className="h-4 w-4" />
          </span>
          <div>
            <h2
              id="saved-jobs-heading"
              className="font-display text-lg font-bold text-[var(--ink)]"
            >
              Saved jobs
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {savedJobs.length} bookmarked listings
            </p>
          </div>
        </div>

        {savedJobsLoading ? (
          <p className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading saved jobs…
          </p>
        ) : savedJobsError ? (
          <p className="text-xs text-[var(--danger)]">{savedJobsError}</p>
        ) : !savedJobs.length ? (
          <p className="text-xs text-[var(--ink-muted)]">
            Save a live listing to keep it here for this student profile.
          </p>
        ) : (
          <div className="space-y-3">
            {savedJobs.map((job) => {
              const detailsUrl = job.job_url || job.apply_url;
              return (
                <article
                  key={job.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 space-y-2.5"
                >
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                      {job.job_title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                      {job.hiring_display} · {job.location}
                      {job.salary ? ` · ${job.salary}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {detailsUrl && (
                      <a
                        href={detailsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-secondary py-1.5 px-3 text-xs"
                      >
                        View live listing
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={removingId === job.id}
                      onClick={() => handleRemove(job.id)}
                      className="btn-danger py-1.5 px-3 text-xs"
                    >
                      <Trash2 className="h-3 w-3" />
                      Remove
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
