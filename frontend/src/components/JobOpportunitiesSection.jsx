import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
  MapPin,
  Search,
  Send,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { fetchJobsCatalog, searchLiveJobs, saveJob, submitApplication } from '../lib/api';

function JobCard({ job, profileId, isSaved, onSaved, onApplied }) {
  const [saving, setSaving] = useState(false);
  const [showApplyForm, setShowApplyForm] = useState(false);
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [appStatus, setAppStatus] = useState({ msg: '', isError: false });

  const handleSave = async () => {
    if (saving || isSaved) return;
    setSaving(true);
    try {
      const result = await saveJob(profileId, {
        id: String(job.id),
        title: job.title,
        hiring_display: job.hiring_display,
        location: job.location,
        salary: job.salary,
        experience: job.experience,
        job_url: job.job_url,
        apply_url: job.apply_url,
      });
      toast.success(result.message || 'Job saved to your profile.');
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this job.');
    } finally {
      setSaving(false);
    }
  };

  const handleApplySubmit = async (e) => {
    e.preventDefault();
    if (submitting || submitted) return;
    setSubmitting(true);
    setAppStatus({ msg: 'Saving your application…', isError: false });
    try {
      const result = await submitApplication({
        profile_id: profileId,
        email: email.trim(),
        phone: phone.trim(),
        job: {
          id: job.id,
          title: job.title,
          hiring_display: job.hiring_display,
          location: job.location,
          salary: job.salary,
          experience: job.experience,
          apply_url: job.apply_url,
        },
      });
      setSubmitted(true);
      setAppStatus({ msg: result.message || 'Application saved.', isError: false });
      toast.success('Application saved to this profile.');
      onApplied();
    } catch (error) {
      const msg =
        error instanceof Error
          ? `Application not sent: ${error.message}`
          : 'Application not sent. Please try again.';
      setAppStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const canSave =
    Number.isInteger(profileId) &&
    job.id !== undefined &&
    job.id !== null &&
    Boolean(job.job_url || job.apply_url);
  const canApply = Number.isInteger(profileId) && Boolean(job.id) && Boolean(job.apply_url);
  const description = job.description || job.summary;
  const tags = [
    job.job_type,
    job.work_mode,
    job.fresher_friendly ? 'Fresher friendly' : null,
    job.source,
    ...(Array.isArray(job.required_skills) ? job.required_skills : []),
  ].filter(Boolean);

  return (
    <article
      data-job-id={job.id !== undefined && job.id !== null ? String(job.id) : undefined}
      className="job-card surface-card flex flex-col rounded-2xl p-5 transition-all hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-md)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h4 className="font-display text-base font-bold text-[var(--ink)] leading-snug">
            {job.title}
          </h4>
          <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-secondary)]">
            <Building2 className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0" />
            <span className="truncate">Hiring: {job.hiring_display}</span>
          </p>
        </div>

        {canSave && (
          <button
            type="button"
            disabled={saving || isSaved}
            onClick={handleSave}
            aria-label={isSaved ? 'Job saved' : 'Save job'}
            title={isSaved ? 'Saved' : 'Save job'}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
              isSaved
                ? 'border-[var(--success-border)] bg-[var(--success-soft)] text-[var(--success)] cursor-default'
                : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
            }`}
          >
            {isSaved ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" />
                Saved
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" />
                {saving ? 'Saving…' : 'Save'}
              </>
            )}
          </button>
        )}
      </div>

      {job.suggestion_reason && (
        <p className="mt-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-medium text-[var(--accent-text)]">
          {job.suggestion_reason}
        </p>
      )}

      {tags.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {tags.map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <dl className="mt-4 grid gap-x-4 gap-y-2 sm:grid-cols-2 text-xs text-[var(--ink-secondary)]">
        {job.location && (
          <div className="flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0" />
            <span className="truncate">{job.location}</span>
          </div>
        )}
        {job.salary && (
          <div className="flex items-center gap-1.5">
            <Wallet className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0" />
            <span className="truncate">{job.salary}</span>
          </div>
        )}
        {job.experience && (
          <div className="flex items-center gap-1.5">
            <Briefcase className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0" />
            <span className="truncate">{job.experience}</span>
          </div>
        )}
        {job.posted_date && (
          <div className="flex items-center gap-1.5">
            <Calendar className="h-3.5 w-3.5 text-[var(--ink-faint)] shrink-0" />
            <span className="truncate">Posted: {job.posted_date}</span>
          </div>
        )}
      </dl>

      <p className="mt-2.5 text-xs text-[var(--ink-muted)]">
        <strong className="text-[var(--ink-secondary)]">Required skills: </strong>
        {Array.isArray(job.required_skills) && job.required_skills.length
          ? job.required_skills.join(', ')
          : 'Not listed by the provider'}
      </p>

      {description && (
        <p className="mt-2.5 line-clamp-3 text-xs leading-relaxed text-[var(--ink-muted)]">
          {description}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
        {job.apply_url && (
          <a
            href={job.apply_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary py-2 px-3.5 text-xs"
          >
            Apply Now
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {job.job_url && (
          <a
            href={job.job_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary py-2 px-3.5 text-xs"
          >
            View details
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {canApply && (
          <button
            type="button"
            onClick={() => setShowApplyForm((prev) => !prev)}
            className="btn-ghost py-2 px-3 text-xs text-[var(--accent-text)]"
          >
            <Send className="h-3.5 w-3.5" />
            {submitted ? 'Application saved' : showApplyForm ? 'Hide tracker form' : 'Log application'}
          </button>
        )}
      </div>

      {canApply && showApplyForm && (
        <form
          onSubmit={handleApplySubmit}
          className="mt-3 grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 sm:grid-cols-2"
        >
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">Email</span>
            <input
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
              className="control-input py-1.5 text-xs"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Phone (optional)
            </span>
            <input
              type="tel"
              maxLength={32}
              autoComplete="tel"
              placeholder="Your phone number"
              className="control-input py-1.5 text-xs"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={submitting || submitted}
              className="btn-primary py-1.5 px-3.5 text-xs"
            >
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {submitted ? 'Application Saved' : 'Send Application'}
            </button>
            {appStatus.msg && (
              <span
                role="status"
                aria-live="polite"
                className={`text-xs ${
                  appStatus.isError ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                }`}
              >
                {appStatus.msg}
              </span>
            )}
          </div>
        </form>
      )}
    </article>
  );
}

export function JobOpportunitiesSection({
  analysis,
  savedJobIds,
  externalQuery,
  onClearExternalQuery,
  onSavedJobsChange,
  onApplicationsChange,
  onStatUpdate,
}) {
  const defaultQuery =
    analysis.job_roles?.[0] ||
    analysis.career_paths?.[0] ||
    (analysis.existing_skills || []).slice(0, 2).join(' ');

  const [query, setQuery] = useState(defaultQuery);
  const [city, setCity] = useState('');
  const [jobType, setJobType] = useState('');
  const [category, setCategory] = useState('');
  const [workMode, setWorkMode] = useState('');
  const [experienceYears, setExperienceYears] = useState('');
  const [fresher, setFresher] = useState(false);

  const [catalog, setCatalog] = useState({
    cities: [],
    categories: [],
    job_types: [],
    work_modes: [],
  });
  const [catalogError, setCatalogError] = useState('');

  const [cityDropdownOpen, setCityDropdownOpen] = useState(false);
  const [activeCityIdx, setActiveCityIdx] = useState(-1);
  const cityContainerRef = useRef(null);

  const [status, setStatus] = useState('');
  const [exactJobs, setExactJobs] = useState([]);
  const [alternatives, setAlternatives] = useState([]);
  const [alternativeEmptyMessage, setAlternativeEmptyMessage] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [nextPage, setNextPage] = useState(null);
  const [loading, setLoading] = useState(false);
  const generationRef = useRef(0);

  const fallbackSkills = useMemo(() => {
    const out = [];
    const seen = new Set();
    const pool = [
      ...(analysis.existing_skills || []),
      ...(typeof analysis.skills === 'string' ? analysis.skills.split(',') : []),
    ];
    for (const s of pool) {
      if (typeof s !== 'string') continue;
      const trimmed = s.trim();
      const key = trimmed.toLocaleLowerCase();
      if (trimmed && !seen.has(key) && out.length < 3) {
        out.push(trimmed);
        seen.add(key);
      }
    }
    return out;
  }, [analysis.existing_skills, analysis.skills]);

  const suggestedQueries = useMemo(() => {
    const list = [
      ...(analysis.job_roles || []).slice(0, 3),
      ...(analysis.existing_skills || []).slice(0, 3),
      ...(analysis.missing_skills || []).slice(0, 2),
    ];
    return [...new Set(list)];
  }, [analysis.job_roles, analysis.existing_skills, analysis.missing_skills]);

  useEffect(() => {
    let active = true;
    fetchJobsCatalog()
      .then((data) => {
        if (!active) return;
        setCatalog({
          cities: Array.isArray(data.cities)
            ? data.cities.filter((c) => c && typeof c.name === 'string' && c.name.trim())
            : [],
          categories: Array.isArray(data.categories)
            ? data.categories.filter((c) => c && typeof c.name === 'string' && c.name.trim())
            : [],
          job_types: Array.isArray(data.job_types)
            ? data.job_types.filter((t) => t && typeof t.value === 'string' && t.value)
            : [],
          work_modes: Array.isArray(data.work_modes)
            ? data.work_modes.filter((w) => w && typeof w.value === 'string' && w.value)
            : [],
        });
      })
      .catch((error) => {
        if (!active) return;
        setCatalogError(
          `Live job filters are unavailable: ${
            error instanceof Error ? error.message : 'Unknown error'
          }. You can still enter a city and search.`
        );
      });
    return () => {
      active = false;
    };
  }, []);

  const cityOptions = useMemo(() => {
    const q = city.trim();
    const norm = q.toLocaleLowerCase();
    const matches = catalog.cities
      .filter((c) => c.name.toLocaleLowerCase().includes(norm))
      .map((c) => ({
        label: c.jobs ? `${c.name} (${c.jobs} jobs)` : c.name,
        value: c.name,
      }));
    const hasExact = catalog.cities.some((c) => c.name.toLocaleLowerCase() === norm);
    if (q && !hasExact) {
      matches.push({ label: `Use "${q}" as city`, value: q });
    }
    return matches;
  }, [catalog.cities, city]);

  const executeSearch = useCallback(
    async (page = 1, isPagination = false, overrideQuery = null) => {
      const searchTerm = (overrideQuery !== null ? overrideQuery : query).trim();
      const requestGen = ++generationRef.current;

      if (!searchTerm) {
        setStatus('Enter a job title or skill to search live listings.');
        setExactJobs([]);
        setAlternatives([]);
        setAlternativeEmptyMessage('');
        setCurrentPage(1);
        setTotalResults(0);
        setHasMore(false);
        setNextPage(null);
        onStatUpdate({ value: '—', label: 'Live job opportunities' });
        return;
      }

      const params = new URLSearchParams({
        q: searchTerm,
        fresher: fresher ? 'true' : 'false',
        page: String(page),
        per_page: '10',
      });
      if (fallbackSkills.length) params.set('skills', fallbackSkills.join(','));
      if (Array.isArray(analysis.job_roles) && analysis.job_roles.length) {
        params.set('job_roles', analysis.job_roles.slice(0, 3).join(','));
      }
      if (city.trim()) params.set('city', city.trim());
      if (jobType) params.set('job_type', jobType);
      if (category) params.set('category', category);
      if (workMode) params.set('work_mode', workMode);
      if (experienceYears !== '') params.set('experience_years', experienceYears);

      setLoading(true);
      if (!isPagination) {
        setExactJobs([]);
        setAlternatives([]);
        setAlternativeEmptyMessage('');
        setHasMore(false);
        setNextPage(null);
      }
      setStatus('Searching live JobsForce India listings…');
      onStatUpdate({ value: '…', label: 'Searching live jobs' });

      try {
        const data = await searchLiveJobs(params);
        if (requestGen !== generationRef.current) return;

        const nextExact = Array.isArray(data.jobs) ? data.jobs : [];
        const nextAlts = Array.isArray(data.alternatives) ? data.alternatives : [];
        const resPage = Number.isInteger(data.page) && data.page > 0 ? data.page : page;
        const resHasMore = data.has_more === true;
        const resNextPage = resHasMore
          ? Number.isInteger(data.next_page) && data.next_page > resPage
            ? data.next_page
            : resPage + 1
          : null;
        const resTotal =
          Number.isSafeInteger(data.total) && data.total >= 0 ? data.total : nextExact.length;

        setExactJobs(nextExact);
        setAlternatives(nextAlts);
        setCurrentPage(resPage);
        setTotalResults(resTotal);
        setHasMore(resHasMore);
        setNextPage(resNextPage);
        onStatUpdate({
          value: String(resTotal + nextAlts.length),
          label: 'Live opportunities found',
        });

        let msg = '';
        if (nextExact.length) {
          msg = `Exact matches from ${data.source}.`;
          if (!resHasMore) {
            msg += data.page_limit_reached
              ? ' Reached the 10-page API limit. Narrow the search to find more listings.'
              : ' No more exact matches are available for this search.';
          }
          setAlternativeEmptyMessage('');
        } else {
          msg = data.message || 'No exact matches found.';
          if (!nextAlts.length) {
            setAlternativeEmptyMessage(
              data.alternative_message ||
                'No suitable live alternatives were returned for these filters. Listings without provider details that confirm your location and fresher experience are excluded.'
            );
          } else {
            msg += ' Suggested alternatives are listed separately below.';
            setAlternativeEmptyMessage('');
          }
        }
        if (data.warning) msg += ` ${data.warning}`;
        if (Array.isArray(data.notes) && data.notes.length) msg += ` ${data.notes.join(' ')}`;
        setStatus(msg);
      } catch (error) {
        if (requestGen !== generationRef.current) return;
        const message = error instanceof Error ? error.message : 'Please try again.';
        toast.error(`Live job search unavailable: ${message}`);
        onStatUpdate({ value: '—', label: 'Live jobs unavailable' });
        if (isPagination) {
          setStatus(
            `Live job search unavailable: ${message} Your current results are unchanged.`
          );
        } else {
          setStatus(`Live job search unavailable: ${message}`);
          setExactJobs([]);
          setAlternatives([]);
          setAlternativeEmptyMessage('');
          setHasMore(false);
          setNextPage(null);
        }
      } finally {
        if (requestGen === generationRef.current) {
          setLoading(false);
        }
      }
    },
    [
      analysis.job_roles,
      category,
      city,
      experienceYears,
      fallbackSkills,
      fresher,
      jobType,
      onStatUpdate,
      query,
      workMode,
    ]
  );

  useEffect(() => {
    executeSearch(1, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (externalQuery) {
      setQuery(externalQuery);
      executeSearch(1, false, externalQuery);
      onClearExternalQuery();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalQuery]);

  const markCriteriaChanged = () => {
    generationRef.current += 1;
    setCurrentPage(1);
    setHasMore(false);
    setNextPage(null);
    setExactJobs([]);
    setAlternatives([]);
    setAlternativeEmptyMessage('');
    setStatus('Search criteria changed. Select Search Jobs to refresh results.');
  };

  return (
    <section
      id="job-opportunities"
      aria-labelledby="job-opportunities-heading"
      className="jobs-section surface-card rounded-2xl p-6 space-y-5"
    >
      <div>
        <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
          JobsForce India
        </span>
        <h2
          id="job-opportunities-heading"
          className="mt-1 font-display text-2xl font-bold text-[var(--ink)]"
        >
          Live Job Opportunities
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Real-time listings and direct employer application links tailored to your analysis.
        </p>
      </div>

      {catalogError && (
        <p className="flex items-start gap-2 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-2.5 text-xs text-[var(--danger)]">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          {catalogError}
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          executeSearch(1, false);
        }}
        className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4 space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1 sm:col-span-2 lg:col-span-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Job title or skill
            </span>
            <input
              type="search"
              maxLength={200}
              placeholder="Recommended role or skill"
              aria-label="Search jobs by title or skill"
              className="control-input py-2 text-sm"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                markCriteriaChanged();
              }}
            />
          </label>

          <div className="relative space-y-1" ref={cityContainerRef}>
            <label
              htmlFor="job-city-input"
              className="block text-[11px] font-semibold text-[var(--ink-secondary)]"
            >
              City
            </label>
            <input
              id="job-city-input"
              type="search"
              maxLength={80}
              placeholder="Type or choose a city"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={cityDropdownOpen && cityOptions.length > 0}
              aria-controls="job-city-suggestions"
              aria-activedescendant={
                activeCityIdx >= 0 ? `job-city-option-${activeCityIdx}` : undefined
              }
              className="control-input py-2 text-sm"
              value={city}
              onFocus={() => setCityDropdownOpen(true)}
              onBlur={() => {
                window.setTimeout(() => {
                  if (!cityContainerRef.current?.contains(document.activeElement)) {
                    setCityDropdownOpen(false);
                    setActiveCityIdx(-1);
                  }
                }, 0);
              }}
              onChange={(e) => {
                setCity(e.target.value);
                setCityDropdownOpen(true);
                setActiveCityIdx(-1);
                markCriteriaChanged();
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setCityDropdownOpen(false);
                  setActiveCityIdx(-1);
                } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  if (!cityOptions.length) return;
                  e.preventDefault();
                  setCityDropdownOpen(true);
                  const dir = e.key === 'ArrowDown' ? 1 : -1;
                  setActiveCityIdx((prev) =>
                    prev === -1
                      ? dir === 1
                        ? 0
                        : cityOptions.length - 1
                      : (prev + dir + cityOptions.length) % cityOptions.length
                  );
                } else if (e.key === 'Enter' && activeCityIdx >= 0 && cityOptions[activeCityIdx]) {
                  e.preventDefault();
                  const chosen = cityOptions[activeCityIdx].value;
                  if (chosen !== city) {
                    setCity(chosen);
                    markCriteriaChanged();
                  }
                  setCityDropdownOpen(false);
                  setActiveCityIdx(-1);
                }
              }}
            />

            {cityDropdownOpen && cityOptions.length > 0 && (
              <div
                id="job-city-suggestions"
                role="listbox"
                className="absolute left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-lg)]"
              >
                {cityOptions.map((opt, idx) => (
                  <button
                    key={`${opt.value}-${idx}`}
                    id={`job-city-option-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={opt.value.toLocaleLowerCase() === city.trim().toLocaleLowerCase()}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      if (opt.value !== city) {
                        setCity(opt.value);
                        markCriteriaChanged();
                      }
                      setCityDropdownOpen(false);
                      setActiveCityIdx(-1);
                    }}
                    className={`w-full rounded-lg px-3 py-1.5 text-left text-xs transition-colors cursor-pointer ${
                      idx === activeCityIdx
                        ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-semibold'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">Job type</span>
            <select
              aria-label="Filter jobs by job type"
              className="control-input py-2 text-sm"
              value={jobType}
              onChange={(e) => {
                setJobType(e.target.value);
                markCriteriaChanged();
              }}
            >
              <option value="">Any job type</option>
              {catalog.job_types.map((jt) => (
                <option key={jt.value} value={jt.value}>
                  {jt.value.replace(/-/g, ' ')}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">Category</span>
            <select
              aria-label="Filter jobs by category"
              className="control-input py-2 text-sm"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                markCriteriaChanged();
              }}
            >
              <option value="">Any category</option>
              {catalog.categories.map((cat) => (
                <option key={cat.name} value={cat.name}>
                  {cat.jobs ? `${cat.name} (${cat.jobs} jobs)` : cat.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Work mode
            </span>
            <select
              aria-label="Filter jobs by work mode"
              className="control-input py-2 text-sm"
              value={workMode}
              onChange={(e) => {
                setWorkMode(e.target.value);
                markCriteriaChanged();
              }}
            >
              <option value="">Any work mode</option>
              {catalog.work_modes.map((wm) => (
                <option key={wm.value} value={wm.value}>
                  {wm.value === 'onsite'
                    ? 'On-site'
                    : wm.value.charAt(0).toUpperCase() + wm.value.slice(1)}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Experience
            </span>
            <select
              aria-label="Filter by years of experience"
              className="control-input py-2 text-sm"
              value={experienceYears}
              onChange={(e) => {
                const val = e.target.value;
                setExperienceYears(val);
                if (Number(val) > 1) setFresher(false);
                markCriteriaChanged();
              }}
            >
              <option value="">Any experience</option>
              {[0, 1, 2, 3, 5].map((yrs) => (
                <option key={yrs} value={String(yrs)}>
                  {yrs === 0 ? '0 years (fresher)' : `${yrs} ${yrs === 1 ? 'year' : 'years'}`}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={fresher}
              onChange={(e) => {
                setFresher(e.target.checked);
                markCriteriaChanged();
              }}
              className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
            />
            Fresher friendly only
          </label>

          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Search className="h-4 w-4" />
            )}
            Search Jobs
          </button>
        </div>
      </form>

      {suggestedQueries.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-[var(--ink-muted)]">
            Suggested from your analysis:
          </span>
          {suggestedQueries.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => {
                setQuery(chip);
                executeSearch(1, false, chip);
              }}
              className="rounded-full border border-[var(--border)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] cursor-pointer"
            >
              {chip}
            </button>
          ))}
        </div>
      )}

      {status && (
        <p role="status" aria-live="polite" className="text-xs text-[var(--ink-muted)]">
          {status}
        </p>
      )}

      {exactJobs.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="space-y-3"
        >
          <h3 className="font-display text-base font-bold text-[var(--ink)]">Exact Matches</h3>
          <div className="grid gap-4 lg:grid-cols-2">
            {exactJobs.map((job, idx) => (
              <JobCard
                key={`${job.id ?? idx}-${idx}`}
                job={job}
                profileId={analysis.profile_id}
                isSaved={savedJobIds.has(String(job.id))}
                onSaved={onSavedJobsChange}
                onApplied={onApplicationsChange}
              />
            ))}
          </div>
        </motion.div>
      )}

      {(alternatives.length > 0 || alternativeEmptyMessage) && (
        <div className="space-y-3">
          <h3 className="font-display text-base font-bold text-[var(--ink)]">
            Suggested Alternatives
          </h3>
          {alternatives.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {alternatives.map((job, idx) => (
                <JobCard
                  key={`alt-${job.id ?? idx}-${idx}`}
                  job={job}
                  profileId={analysis.profile_id}
                  isSaved={savedJobIds.has(String(job.id))}
                  onSaved={onSavedJobsChange}
                  onApplied={onApplicationsChange}
                />
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-xs text-[var(--ink-muted)]">
              {alternativeEmptyMessage}
            </p>
          )}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-[var(--border-subtle)] pt-4">
        <span className="font-mono-num text-xs text-[var(--ink-muted)]">
          Exact matches — Page {currentPage} · {exactJobs.length} shown · {totalResults} total
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading || currentPage <= 1}
            onClick={() => executeSearch(currentPage - 1, true)}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <button
            type="button"
            disabled={loading || !hasMore || nextPage === null}
            onClick={() => executeSearch(nextPage, true)}
            className="btn-secondary py-1.5 px-3 text-xs"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {(exactJobs.length > 0 || alternatives.length > 0) && (
        <p className="text-[11px] text-[var(--ink-faint)]">
          Pagination applies to exact matches only; suggested alternatives are not paginated.
        </p>
      )}
    </section>
  );
}
