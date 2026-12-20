import { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Flame,
  Loader2,
  Pencil,
  Plus,
  Target,
  Trash2,
  Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  addLearningLanguage,
  deleteLearningSession,
  fetchLearningDashboard,
  saveLearningSession,
  setCurrentLearningLanguage,
  updateLearningGoals,
} from '../lib/api';
import { formatComparison, formatHours, localDateISO } from '../lib/format';
import { ProgressRing } from './ProgressRing';

function StatTile({ value, label, icon: Icon }) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--ink-faint)]">
          {label}
        </span>
        {Icon && <Icon className="h-4 w-4 text-[var(--accent)]" />}
      </div>
      <strong className="mt-2 block font-mono-num text-xl sm:text-2xl font-bold text-[var(--ink)]">
        {value}
      </strong>
    </div>
  );
}

function GoalProgressRow({ goal, label }) {
  if (!goal) return null;
  const pct = Math.max(0, Math.min(Number(goal.progress_percentage) || 0, 100));
  return (
    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ink)]">{label}</span>
        {goal.goal_minutes ? (
          <span className="font-mono-num text-[var(--ink-secondary)]">
            {formatHours(goal.studied_minutes)} / {formatHours(goal.goal_minutes)}{' '}
            <strong className="text-[var(--accent-text)]">({goal.progress_percentage}%)</strong>
          </span>
        ) : (
          <span className="text-[var(--ink-muted)]">Set a study-time goal to track progress</span>
        )}
      </div>

      {goal.goal_minutes ? (
        <>
          <div
            role="progressbar"
            aria-label={`${label} study goal progress`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--chart-track)]"
          >
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: pct / 100 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              style={{
                transformOrigin: 'left',
                backgroundColor: goal.achieved ? 'var(--success)' : 'var(--accent)',
              }}
              className="h-full w-full rounded-full"
            />
          </div>
          {goal.achieved && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success)]">
              <Trophy className="h-3.5 w-3.5" />
              Goal achieved — great work!
            </p>
          )}
        </>
      ) : null}
    </div>
  );
}

function ActivityBarChart({ items, isMonth }) {
  const data = (Array.isArray(items) ? items : []).map((item) => ({
    label: isMonth
      ? item.day === 1 || item.day % 5 === 0
        ? String(item.day)
        : ''
      : String(item.day),
    fullDate: item.date,
    minutes: Number(item.minutes) || 0,
  }));

  return (
    <div
      className="h-56 w-full"
      role="img"
      aria-label={
        isMonth
          ? 'Daily study minutes for the selected month'
          : 'Daily study minutes from Monday through Sunday'
      }
    >
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--chart-grid)" />
          <XAxis
            dataKey="label"
            axisLine={false}
            tickLine={false}
            tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
            interval={0}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            allowDecimals={false}
            tick={{ fill: 'var(--chart-tick)', fontSize: 11 }}
          />
          <Tooltip
            cursor={{ fill: 'var(--bg-hover)' }}
            contentStyle={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-strong)',
              borderRadius: '10px',
              color: 'var(--ink)',
              boxShadow: 'var(--shadow-md)',
              fontSize: '12px',
            }}
            labelFormatter={(_, payload) => payload?.[0]?.payload?.fullDate || ''}
            formatter={(value) => [`${value} min`, 'Study time']}
          />
          <Bar
            dataKey="minutes"
            fill="var(--chart-bar)"
            radius={[5, 5, 0, 0]}
            maxBarSize={isMonth ? 14 : 38}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

const SECTION_LINKS = [
  ['learning-overview', 'Overview'],
  ['study-goals', 'Goals & streak'],
  ['language-tracker', 'Languages'],
  ['session-log', 'Study sessions'],
  ['weekly-report', 'Weekly report'],
  ['monthly-report', 'Monthly report'],
];

const QUICK_ACCESS = [
  ['#career-matches', 'Career analysis'],
  ['#learning-dashboard', 'Learning progress'],
  ['#job-opportunities', 'Job opportunities'],
  ['#resume-upload-heading', 'Resume upload'],
  ['#my-applications', 'My applications'],
  ['#saved-jobs', 'Saved jobs'],
  ['#career-chat', 'AI chatbot'],
];

export function LearningDashboardSection({
  analysis,
  profileId,
  roadmapProgress,
  liveJobStat,
}) {
  const [selectedWeek, setSelectedWeek] = useState(localDateISO);
  const [selectedMonth, setSelectedMonth] = useState(() => localDateISO().slice(0, 7));
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [goalValues, setGoalValues] = useState({
    daily_minutes: '',
    weekly_minutes: '',
    monthly_minutes: '',
  });
  const [savingGoals, setSavingGoals] = useState(false);
  const [goalStatus, setGoalStatus] = useState({ msg: '', isError: false });

  const [newLanguage, setNewLanguage] = useState('');
  const [savingLanguage, setSavingLanguage] = useState(false);
  const [languageStatus, setLanguageStatus] = useState({ msg: '', isError: false });

  const [editingSessionId, setEditingSessionId] = useState(null);
  const [sessionForm, setSessionForm] = useState({
    language_id: '',
    topic: '',
    session_date: localDateISO(),
    duration: '',
    duration_unit: 'minutes',
    exercises_completed: '0',
    notes: '',
  });
  const [savingSession, setSavingSession] = useState(false);
  const [deletingSessionId, setDeletingSessionId] = useState(null);
  const [sessionStatus, setSessionStatus] = useState({ msg: '', isError: false });

  const refreshDashboard = useCallback(
    async (week = selectedWeek, month = selectedMonth) => {
      setLoadError('');
      try {
        const data = await fetchLearningDashboard(profileId, week, month);
        setDashboard(data);
        setGoalValues({
          daily_minutes: data.goals?.daily?.goal_minutes ?? '',
          weekly_minutes: data.goals?.weekly?.goal_minutes ?? '',
          monthly_minutes: data.goals?.monthly?.goal_minutes ?? '',
        });
        setSessionForm((prev) => {
          const validCurrent = data.languages.some(
            (lang) => String(lang.id) === String(prev.language_id)
          );
          return {
            ...prev,
            language_id: validCurrent
              ? prev.language_id
              : data.current_language_id
                ? String(data.current_language_id)
                : data.languages[0]
                  ? String(data.languages[0].id)
                  : '',
          };
        });
      } catch (error) {
        setLoadError(error instanceof Error ? error.message : 'Could not load learning dashboard.');
      } finally {
        setLoading(false);
      }
    },
    [profileId, selectedWeek, selectedMonth]
  );

  useEffect(() => {
    setLoading(true);
    refreshDashboard(selectedWeek, selectedMonth);
  }, [refreshDashboard, selectedWeek, selectedMonth]);

  const handleSaveGoals = async (e) => {
    e.preventDefault();
    setSavingGoals(true);
    setGoalStatus({ msg: '', isError: false });
    try {
      const payload = {
        daily_minutes: String(goalValues.daily_minutes).trim()
          ? Number(goalValues.daily_minutes)
          : null,
        weekly_minutes: String(goalValues.weekly_minutes).trim()
          ? Number(goalValues.weekly_minutes)
          : null,
        monthly_minutes: String(goalValues.monthly_minutes).trim()
          ? Number(goalValues.monthly_minutes)
          : null,
      };
      const result = await updateLearningGoals(profileId, payload);
      toast.success(result.message || 'Study goals saved.');
      setGoalStatus({ msg: 'Study goals saved.', isError: false });
      await refreshDashboard();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not save study goals.';
      setGoalStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setSavingGoals(false);
    }
  };

  const handleAddLanguage = async (e) => {
    e.preventDefault();
    if (!newLanguage) return;
    setSavingLanguage(true);
    setLanguageStatus({ msg: '', isError: false });
    try {
      const result = await addLearningLanguage(profileId, newLanguage);
      toast.success(result.message || 'Language added to your tracker.');
      setLanguageStatus({ msg: 'Language added to your tracker.', isError: false });
      setNewLanguage('');
      await refreshDashboard();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not add language.';
      setLanguageStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setSavingLanguage(false);
    }
  };

  const handleSelectCurrentLanguage = async (languageId) => {
    setSavingLanguage(true);
    setLanguageStatus({ msg: '', isError: false });
    try {
      const result = await setCurrentLearningLanguage(profileId, languageId);
      toast.success(result.message || 'Current learning language updated.');
      setLanguageStatus({ msg: 'Current learning language updated.', isError: false });
      await refreshDashboard();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not update current language.';
      setLanguageStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setSavingLanguage(false);
    }
  };

  const resetSessionForm = () => {
    setEditingSessionId(null);
    setSessionForm({
      language_id: dashboard?.current_language_id
        ? String(dashboard.current_language_id)
        : dashboard?.languages?.[0]
          ? String(dashboard.languages[0].id)
          : '',
      topic: '',
      session_date: localDateISO(),
      duration: '',
      duration_unit: 'minutes',
      exercises_completed: '0',
      notes: '',
    });
  };

  const handleSaveSession = async (e) => {
    e.preventDefault();
    if (!dashboard?.languages?.length) {
      setSessionStatus({
        msg: 'Add a programming language before recording a session.',
        isError: true,
      });
      return;
    }
    setSavingSession(true);
    setSessionStatus({ msg: '', isError: false });
    try {
      const payload = {
        language_id: Number(sessionForm.language_id),
        topic: sessionForm.topic.trim(),
        session_date: sessionForm.session_date,
        duration: sessionForm.duration,
        duration_unit: sessionForm.duration_unit,
        exercises_completed: Number(sessionForm.exercises_completed),
        notes: sessionForm.notes.trim(),
      };
      const result = await saveLearningSession(profileId, payload, editingSessionId);
      const wasEditing = editingSessionId !== null;
      resetSessionForm();
      const msg = wasEditing ? 'Learning session updated.' : 'Learning session saved.';
      setSessionStatus({ msg, isError: false });
      toast.success(result.message || msg);
      await refreshDashboard();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not save learning session.';
      setSessionStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setSavingSession(false);
    }
  };

  const handleEditSession = (session) => {
    setEditingSessionId(session.id);
    setSessionForm({
      language_id: String(session.language_id),
      topic: session.topic,
      session_date: session.session_date,
      duration: String(session.duration_minutes),
      duration_unit: 'minutes',
      exercises_completed: String(session.exercises_completed),
      notes: session.notes || '',
    });
    document.getElementById('session-log')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleDeleteSession = async (sessionId) => {
    setDeletingSessionId(sessionId);
    setSessionStatus({ msg: '', isError: false });
    try {
      const result = await deleteLearningSession(profileId, sessionId);
      if (editingSessionId === sessionId) {
        resetSessionForm();
      }
      setSessionStatus({ msg: 'Learning session deleted.', isError: false });
      toast.success(result.message || 'Learning session deleted.');
      await refreshDashboard();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not delete learning session.';
      setSessionStatus({ msg, isError: true });
      toast.error(msg);
    } finally {
      setDeletingSessionId(null);
    }
  };

  const navigateWeek = (days) => {
    const dt = new Date(`${selectedWeek}T12:00:00`);
    dt.setDate(dt.getDate() + days);
    setSelectedWeek(dt.toISOString().slice(0, 10));
  };

  const navigateMonth = (offset) => {
    const [year, month] = selectedMonth.split('-').map(Number);
    const dt = new Date(year, month - 1 + offset, 1, 12);
    setSelectedMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  if (loading && !dashboard) {
    return (
      <section
        id="learning-dashboard"
        aria-labelledby="learning-dashboard-heading"
        className="surface-card rounded-2xl p-8 flex items-center justify-center gap-3 text-sm text-[var(--ink-muted)]"
      >
        <Loader2 className="h-5 w-5 animate-spin text-[var(--accent)]" />
        Loading learning progress dashboard…
      </section>
    );
  }

  if (loadError && !dashboard) {
    return (
      <section
        id="learning-dashboard"
        aria-labelledby="learning-dashboard-heading"
        className="surface-card rounded-2xl p-6 space-y-2"
      >
        <h2
          id="learning-dashboard-heading"
          className="font-display text-2xl font-bold text-[var(--ink)]"
        >
          Learning Progress Dashboard
        </h2>
        <p role="status" className="flex items-center gap-2 text-sm text-[var(--danger)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {loadError}
        </p>
      </section>
    );
  }

  const tasks = Array.isArray(roadmapProgress?.tasks) ? roadmapProgress.tasks : [];
  const completedTasks = Number.isFinite(roadmapProgress?.completed_tasks)
    ? roadmapProgress.completed_tasks
    : tasks.filter((t) => t.completed).length;
  const totalTasks = Number.isFinite(roadmapProgress?.total_tasks)
    ? roadmapProgress.total_tasks
    : tasks.length;
  const progressPct = Number.isFinite(roadmapProgress?.progress_percentage)
    ? roadmapProgress.progress_percentage
    : totalTasks
      ? Math.round((completedTasks / totalTasks) * 1000) / 10
      : 0;

  const totalStudyMinutes = dashboard.sessions.reduce((sum, s) => sum + s.duration_minutes, 0);
  const allLanguageMinutes = dashboard.languages.reduce((sum, l) => sum + l.study_minutes, 0);

  return (
    <section
      id="learning-dashboard"
      aria-labelledby="learning-dashboard-heading"
      className="space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
            Study analytics
          </span>
          <h2
            id="learning-dashboard-heading"
            className="mt-1 font-display text-2xl font-bold text-[var(--ink)]"
          >
            Learning Progress Dashboard
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Track your roadmap and recorded study sessions. All metrics reflect real entries saved
            to your profile.
          </p>
        </div>
      </div>

      <nav aria-label="Learning dashboard sections" className="flex flex-wrap gap-2">
        {SECTION_LINKS.map(([targetId, label]) => (
          <a
            key={targetId}
            href={`#${targetId}`}
            className="rounded-full border border-[var(--border)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-text)]"
          >
            {label}
          </a>
        ))}
      </nav>

      {/* Overview */}
      <section id="learning-overview" className="surface-card rounded-2xl p-6 space-y-5">
        <h3 className="font-display text-lg font-bold text-[var(--ink)]">
          Overall learning progress
        </h3>
        <div className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)] items-center">
          <div className="flex flex-col items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-8 py-5">
            <ProgressRing value={progressPct} label="Roadmap" size={124} strokeWidth={9} />
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              {completedTasks} of {totalTasks} tasks complete
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <StatTile
              value={formatHours(totalStudyMinutes)}
              label="Learning hours tracked"
              icon={Clock}
            />
            <StatTile
              value={String(dashboard.streak.current_days)}
              label="Learning streak (days)"
              icon={Flame}
            />
            <StatTile
              value={String(dashboard.sessions.length)}
              label="Recorded learning sessions"
              icon={Calendar}
            />
            <StatTile
              value={liveJobStat?.value ?? '—'}
              label={liveJobStat?.label ?? 'Live job opportunities'}
              icon={Target}
            />
          </div>
        </div>
      </section>

      {/* Goals & Streak + Language Tracker */}
      <div className="grid gap-5 xl:grid-cols-2">
        <section id="study-goals" className="surface-card rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">
              Study goals & learning streak
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Calculated from actual study sessions saved to your profile.
            </p>
          </div>

          <div className="space-y-2.5">
            <GoalProgressRow goal={dashboard.goals.daily} label="Today" />
            <GoalProgressRow goal={dashboard.goals.weekly} label="This week" />
            <GoalProgressRow goal={dashboard.goals.monthly} label="This month" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <StatTile
              value={String(dashboard.streak.current_days)}
              label="Current streak (days)"
              icon={Flame}
            />
            <StatTile
              value={String(dashboard.streak.longest_days)}
              label="Longest streak (days)"
              icon={Trophy}
            />
          </div>

          <form
            onSubmit={handleSaveGoals}
            className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ['daily_minutes', 'Daily (min)'],
                ['weekly_minutes', 'Weekly (min)'],
                ['monthly_minutes', 'Monthly (min)'],
              ].map(([key, label]) => (
                <label key={key} className="block space-y-1">
                  <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                    {label}
                  </span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Minutes"
                    className="control-input py-2 text-sm font-mono-num"
                    value={goalValues[key]}
                    onChange={(e) =>
                      setGoalValues((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={savingGoals} className="btn-primary">
                {savingGoals && <Loader2 className="h-4 w-4 animate-spin" />}
                Save study goals
              </button>
              {goalStatus.msg && (
                <span
                  role="status"
                  className={`text-xs ${
                    goalStatus.isError ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                  }`}
                >
                  {goalStatus.msg}
                </span>
              )}
            </div>
          </form>
        </section>

        <section id="language-tracker" className="surface-card rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">
              Programming language tracker
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Bars show each language&apos;s share of your total recorded study time.
            </p>
          </div>

          <form onSubmit={handleAddLanguage} className="flex flex-wrap items-end gap-2.5">
            <label className="flex-1 min-w-[160px] space-y-1">
              <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
                Add a language
              </span>
              <select
                className="control-input py-2 text-sm"
                value={newLanguage}
                onChange={(e) => setNewLanguage(e.target.value)}
              >
                <option value="" disabled>
                  Choose a language
                </option>
                {dashboard.supported_languages.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="submit"
              disabled={savingLanguage || !newLanguage}
              className="btn-primary py-2.5"
            >
              <Plus className="h-4 w-4" />
              Add language
            </button>
          </form>

          {languageStatus.msg && (
            <p
              role="status"
              className={`text-xs ${
                languageStatus.isError ? 'text-[var(--danger)]' : 'text-[var(--success)]'
              }`}
            >
              {languageStatus.msg}
            </p>
          )}

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Current learning language
            </span>
            <select
              aria-label="Current learning language"
              className="control-input py-2 text-sm"
              disabled={!dashboard.languages.length || savingLanguage}
              value={dashboard.current_language_id || ''}
              onChange={(e) => handleSelectCurrentLanguage(e.target.value)}
            >
              {!dashboard.languages.length ? (
                <option value="">Add a language to begin</option>
              ) : (
                dashboard.languages.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.language}
                  </option>
                ))
              )}
            </select>
          </label>

          <div className="space-y-2.5">
            {dashboard.languages.length ? (
              dashboard.languages.map((lang) => {
                const share =
                  allLanguageMinutes > 0 ? (lang.study_minutes / allLanguageMinutes) * 100 : 0;
                return (
                  <article
                    key={lang.id}
                    className="language-progress-card rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="flex items-center gap-2 font-display text-sm font-bold text-[var(--ink)]">
                        <Code2 className="h-4 w-4 text-[var(--accent)]" />
                        {lang.language}
                        {lang.is_current && (
                          <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--accent-text)]">
                            Current
                          </span>
                        )}
                      </h4>
                      <span className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                        {formatHours(lang.study_minutes)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] font-mono-num">
                      {lang.session_count} sessions · {lang.topic_count} topics ·{' '}
                      {lang.exercises_completed} exercises
                    </p>
                    <div
                      role="img"
                      aria-label={`${Math.round(share)}% of recorded programming study time`}
                      className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--chart-track)]"
                    >
                      <motion.div
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: share / 100 }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                        style={{ transformOrigin: 'left' }}
                        className="h-full w-full rounded-full bg-[var(--accent)]"
                      />
                    </div>
                  </article>
                );
              })
            ) : (
              <p className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--ink-muted)]">
                No languages added yet. Choose one above to start tracking.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Record a Learning Session */}
      <section id="session-log" className="surface-card rounded-2xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-lg font-bold text-[var(--ink)]">
            {editingSessionId !== null ? 'Edit learning session' : 'Record a learning session'}
          </h3>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Log only study time and coding exercises you completed.
          </p>
        </div>

        <form onSubmit={handleSaveSession} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Programming language
            </span>
            <select
              className="control-input py-2 text-sm"
              disabled={!dashboard.languages.length}
              value={sessionForm.language_id}
              onChange={(e) => setSessionForm((p) => ({ ...p, language_id: e.target.value }))}
            >
              {!dashboard.languages.length ? (
                <option value="">Add a language first</option>
              ) : (
                dashboard.languages.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {lang.language}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Topic studied</span>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="e.g., Loops & recursion"
              className="control-input py-2 text-sm"
              value={sessionForm.topic}
              onChange={(e) => setSessionForm((p) => ({ ...p, topic: e.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Session date</span>
            <input
              type="date"
              required
              max={localDateISO()}
              className="control-input py-2 text-sm font-mono-num"
              value={sessionForm.session_date}
              onChange={(e) => setSessionForm((p) => ({ ...p, session_date: e.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Study duration
            </span>
            <input
              type="number"
              required
              min="0.01"
              step="any"
              placeholder="e.g., 45"
              className="control-input py-2 text-sm font-mono-num"
              value={sessionForm.duration}
              onChange={(e) => setSessionForm((p) => ({ ...p, duration: e.target.value }))}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">Duration unit</span>
            <select
              className="control-input py-2 text-sm"
              value={sessionForm.duration_unit}
              onChange={(e) => setSessionForm((p) => ({ ...p, duration_unit: e.target.value }))}
            >
              <option value="minutes">Minutes</option>
              <option value="hours">Hours</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Coding exercises completed
            </span>
            <input
              type="number"
              min="0"
              step="1"
              className="control-input py-2 text-sm font-mono-num"
              value={sessionForm.exercises_completed}
              onChange={(e) =>
                setSessionForm((p) => ({ ...p, exercises_completed: e.target.value }))
              }
            />
          </label>

          <label className="block space-y-1 sm:col-span-2 lg:col-span-3">
            <span className="text-xs font-semibold text-[var(--ink-secondary)]">
              Notes (optional)
            </span>
            <textarea
              rows={2}
              maxLength={2000}
              placeholder="Key takeaways or blockers…"
              className="control-input resize-y text-sm"
              value={sessionForm.notes}
              onChange={(e) => setSessionForm((p) => ({ ...p, notes: e.target.value }))}
            />
          </label>

          <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-3">
            <button type="submit" disabled={savingSession} className="btn-primary">
              {savingSession && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingSessionId !== null ? 'Update learning session' : 'Save learning session'}
            </button>
            {editingSessionId !== null && (
              <button type="button" onClick={resetSessionForm} className="btn-secondary">
                Cancel edit
              </button>
            )}
            {sessionStatus.msg && (
              <span
                role="status"
                className={`text-xs ${
                  sessionStatus.isError ? 'text-[var(--danger)]' : 'text-[var(--success)]'
                }`}
              >
                {sessionStatus.msg}
              </span>
            )}
          </div>
        </form>

        <div className="border-t border-[var(--border-subtle)] pt-5 space-y-3">
          <h4 className="font-display text-sm font-bold text-[var(--ink)]">
            Your recorded sessions ({dashboard.sessions.length})
          </h4>
          {dashboard.sessions.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {dashboard.sessions.map((session) => (
                <article
                  key={session.id}
                  className="learning-session-card flex flex-col justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="font-display text-sm font-bold text-[var(--ink)]">
                        {session.topic}
                      </h5>
                      <span className="shrink-0 rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent-text)]">
                        {session.language}
                      </span>
                    </div>
                    <p className="mt-1 font-mono-num text-xs text-[var(--ink-muted)]">
                      {session.session_date} · {formatHours(session.duration_minutes)} ·{' '}
                      {session.exercises_completed} exercises
                    </p>
                    {session.notes && (
                      <p className="mt-2 text-xs leading-relaxed text-[var(--ink-secondary)]">
                        {session.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleEditSession(session)}
                      className="btn-secondary py-1.5 px-3 text-xs"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={deletingSessionId === session.id}
                      onClick={() => handleDeleteSession(session.id)}
                      className="btn-danger py-1.5 px-3 text-xs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-[var(--ink-muted)]">
              No learning sessions have been recorded for this profile yet.
            </p>
          )}
        </div>
      </section>

      {/* Recent Activity & Quick Access */}
      <div className="grid gap-5 lg:grid-cols-2">
        <section id="recent-activity" className="surface-card rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">
              Recent learning activity
            </h3>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Your most recently saved study sessions.
            </p>
          </div>
          {dashboard.sessions.length ? (
            <div className="divide-y divide-[var(--border-subtle)]">
              {dashboard.sessions.slice(0, 4).map((session) => (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[var(--ink)]">
                      {session.topic}{' '}
                      <span className="font-normal text-[var(--ink-muted)]">
                        · {session.language}
                      </span>
                    </p>
                    <p className="font-mono-num text-[11px] text-[var(--ink-faint)]">
                      {session.session_date}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono-num text-xs font-semibold text-[var(--accent-text)]">
                    {formatHours(session.duration_minutes)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              Your saved study sessions will appear here.
            </p>
          )}
        </section>

        <section id="quick-access" className="surface-card rounded-2xl p-6 space-y-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">Quick access</h3>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Jump directly to any career workspace module.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUICK_ACCESS.map(([href, label]) => (
              <a
                key={href}
                href={href}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] px-3.5 py-2 text-xs font-medium text-[var(--ink-secondary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)]"
              >
                {label}
              </a>
            ))}
          </div>
        </section>
      </div>

      {/* Weekly Report */}
      <section id="weekly-report" className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-[var(--ink)]">
            Weekly learning report
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateWeek(-7)}
              className="btn-secondary py-1.5 px-2.5 text-xs"
              aria-label="Previous week"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              aria-label="Choose a date in the week"
              className="control-input w-auto py-1.5 text-xs font-mono-num"
              value={selectedWeek}
              onChange={(e) => e.target.value && setSelectedWeek(e.target.value)}
            />
            <button
              type="button"
              onClick={() => navigateWeek(7)}
              className="btn-secondary py-1.5 px-2.5 text-xs"
              aria-label="Next week"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          <StatTile value={formatHours(dashboard.weekly.totals.study_minutes)} label="Study hours" />
          <StatTile value={String(dashboard.weekly.totals.session_count)} label="Sessions" />
          <StatTile value={String(dashboard.weekly.totals.topic_count)} label="Topics" />
          <StatTile
            value={String(dashboard.weekly.totals.exercises_completed)}
            label="Exercises"
          />
        </div>

        <GoalProgressRow goal={dashboard.weekly.goal} label="Selected week" />
        <p className="text-xs text-[var(--ink-muted)]">
          {formatComparison(dashboard.weekly.comparison)}
        </p>

        <ActivityBarChart items={dashboard.weekly.daily_activity} isMonth={false} />

        <p className="text-xs text-[var(--ink-secondary)]">
          <strong className="text-[var(--ink)]">Topics covered: </strong>
          {dashboard.weekly.totals.topics.length
            ? dashboard.weekly.totals.topics.join(', ')
            : 'No topics recorded'}
        </p>
      </section>

      {/* Monthly Report */}
      <section id="monthly-report" className="surface-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h3 className="font-display text-lg font-bold text-[var(--ink)]">
            Monthly learning report
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => navigateMonth(-1)}
              className="btn-secondary py-1.5 px-2.5 text-xs"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="month"
              aria-label="Choose a month"
              className="control-input w-auto py-1.5 text-xs font-mono-num"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
            />
            <button
              type="button"
              onClick={() => navigateMonth(1)}
              className="btn-secondary py-1.5 px-2.5 text-xs"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
          <StatTile
            value={formatHours(dashboard.monthly.totals.study_minutes)}
            label="Study hours"
          />
          <StatTile value={String(dashboard.monthly.totals.session_count)} label="Sessions" />
          <StatTile
            value={String(dashboard.monthly.languages_studied.length)}
            label="Languages"
          />
          <StatTile value={String(dashboard.monthly.totals.topic_count)} label="Topics" />
          <StatTile
            value={String(dashboard.monthly.totals.exercises_completed)}
            label="Exercises"
          />
        </div>

        <GoalProgressRow goal={dashboard.monthly.goal} label="Selected month" />
        <p className="text-xs text-[var(--ink-muted)]">
          {formatComparison(dashboard.monthly.comparison)}
        </p>

        <ActivityBarChart items={dashboard.monthly.daily_activity} isMonth />

        <div className="space-y-1 text-xs text-[var(--ink-secondary)]">
          <p>
            <strong className="text-[var(--ink)]">Topics covered: </strong>
            {dashboard.monthly.totals.topics.length
              ? dashboard.monthly.totals.topics.join(', ')
              : 'No topics recorded'}
          </p>
          <p>
            <strong className="text-[var(--ink)]">Programming languages: </strong>
            {dashboard.monthly.languages_studied.length
              ? dashboard.monthly.languages_studied.join(', ')
              : 'No languages studied'}
          </p>
        </div>
      </section>

      {Array.isArray(analysis?.recommended_courses) && analysis.recommended_courses.length > 0 && (
        <section id="learning-resources" className="surface-card rounded-2xl p-6 space-y-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[var(--ink)]">
              Recommended learning resources
            </h3>
            <p className="text-xs text-[var(--ink-muted)]">
              Courses matched to your career analysis.
            </p>
          </div>
          <ul className="grid gap-2 sm:grid-cols-2 text-sm text-[var(--ink-secondary)]">
            {analysis.recommended_courses.map((course) => (
              <li
                key={course}
                className="flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5"
              >
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" />
                <span>{course}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
