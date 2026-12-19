import { useState } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, Check, ListChecks, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { updateLearningProgressTask } from '../lib/api';

export function LearningProgressCard({ id, profileId, progressData, loadError, onProgressChange }) {
  const [savingIndex, setSavingIndex] = useState(null);
  const [statusMessage, setStatusMessage] = useState(loadError || progressData?.message || '');
  const [statusIsError, setStatusIsError] = useState(Boolean(loadError));

  const tasks = Array.isArray(progressData?.tasks) ? progressData.tasks : [];
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed === true).length;
  const remaining = total - completed;
  const percentage = total ? Math.round((completed / total) * 1000) / 10 : 0;

  const handleToggle = async (task) => {
    if (loadError || savingIndex !== null) return;
    const nextCompleted = !task.completed;
    const optimisticTasks = tasks.map((t) =>
      t.index === task.index ? { ...t, completed: nextCompleted } : t
    );
    const optimisticCompleted = optimisticTasks.filter((t) => t.completed).length;

    onProgressChange({
      ...progressData,
      tasks: optimisticTasks,
      completed_tasks: optimisticCompleted,
      total_tasks: optimisticTasks.length,
      progress_percentage: optimisticTasks.length
        ? Math.round((optimisticCompleted / optimisticTasks.length) * 1000) / 10
        : 0,
    });

    setSavingIndex(task.index);
    setStatusIsError(false);
    setStatusMessage('Saving progress…');

    try {
      const result = await updateLearningProgressTask(profileId, task.index, nextCompleted);
      onProgressChange(result);
      setStatusMessage('Progress saved.');
      toast.success('Roadmap progress saved.');
    } catch (error) {
      // Revert optimistic change
      onProgressChange(progressData);
      const msg = error instanceof Error ? error.message : 'Could not save learning progress.';
      setStatusIsError(true);
      setStatusMessage(msg);
      toast.error(msg);
    } finally {
      setSavingIndex(null);
    }
  };

  return (
    <article
      id={id}
      className="result-card surface-card rounded-2xl p-6 transition-colors"
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <ListChecks className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--ink)]">
              Beginner Learning Roadmap
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Completed: <strong className="font-mono-num text-[var(--ink)]">{completed}</strong> ·
              Remaining: <strong className="font-mono-num text-[var(--ink)]">{remaining}</strong> of{' '}
              <strong className="font-mono-num text-[var(--ink)]">{total}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono-num text-2xl font-bold text-[var(--accent-text)]">
            {percentage.toFixed(1)}%
          </span>
          <span className="text-xs font-medium text-[var(--ink-muted)]">complete</span>
        </div>
      </div>

      {total > 0 && (
        <div
          role="progressbar"
          aria-label="Overall learning progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percentage}
          className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[var(--chart-track)]"
        >
          <motion.div
            initial={{ scaleX: 0 }}
            animate={{ scaleX: percentage / 100 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            style={{ transformOrigin: 'left' }}
            className="h-full w-full rounded-full bg-[var(--accent)]"
          />
        </div>
      )}

      {statusMessage && (
        <p
          role="status"
          className={`mt-3 flex items-center gap-1.5 text-xs ${
            statusIsError ? 'text-[var(--danger)]' : 'text-[var(--ink-muted)]'
          }`}
        >
          {statusIsError && <AlertCircle className="h-3.5 w-3.5 shrink-0" />}
          {savingIndex !== null && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
          <span>{statusMessage}</span>
        </p>
      )}

      {tasks.length > 0 ? (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {tasks.map((task) => {
            const isChecked = task.completed === true;
            const isDisabled = Boolean(loadError) || savingIndex !== null;
            return (
              <li key={task.index}>
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 transition-all cursor-pointer ${
                    isChecked
                      ? 'border-[var(--success-border)] bg-[var(--success-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)] hover:border-[var(--border-strong)]'
                  } ${isDisabled ? 'opacity-70 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="checkbox"
                    id={`roadmap-task-${profileId}-${task.index}`}
                    checked={isChecked}
                    disabled={isDisabled}
                    onChange={() => handleToggle(task)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                      isChecked
                        ? 'border-[var(--success)] bg-[var(--success)] text-white'
                        : 'border-[var(--border-strong)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    {isChecked && <Check className="h-3.5 w-3.5" strokeWidth={3} />}
                  </span>
                  <span
                    className={`text-sm leading-snug ${
                      isChecked
                        ? 'line-through text-[var(--ink-muted)]'
                        : 'text-[var(--ink-secondary)] font-medium'
                    }`}
                  >
                    {task.task}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        !loadError && (
          <p className="mt-4 text-sm text-[var(--ink-muted)]">
            No learning roadmap tasks are available for this profile yet.
          </p>
        )
      )}
    </article>
  );
}

