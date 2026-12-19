import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, FileText, Loader2, Sparkles, UploadCloud } from 'lucide-react';
import { toast } from 'sonner';
import { extractResume } from '../lib/api';
import { formatSkillName } from '../lib/format';

export function ResumeUploadSection({ onApplyDetails }) {
  const fileInputRef = useRef(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [status, setStatus] = useState({ message: '', isError: false });
  const [reviewData, setReviewData] = useState(null);

  const handleFileSelect = (file) => {
    setReviewData(null);
    setStatus({ message: '', isError: false });
    if (file) {
      setSelectedFile(file);
    }
  };

  const handleExtract = async () => {
    setReviewData(null);
    const file = selectedFile;
    if (!file) {
      setStatus({ message: 'Choose a PDF resume first.', isError: true });
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setStatus({ message: 'Only PDF resume files are accepted.', isError: true });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setStatus({ message: 'Resume files must be 5 MB or smaller.', isError: true });
      return;
    }

    setIsExtracting(true);
    setStatus({ message: 'Reading selectable text from the PDF…', isError: false });

    try {
      const data = await extractResume(file);
      const extracted = data.extracted;
      setReviewData({
        name: extracted.name || '',
        education: extracted.education || '',
        skills: Array.isArray(extracted.skills)
          ? extracted.skills.map(formatSkillName).join(', ')
          : '',
        projects: Array.isArray(extracted.projects) ? extracted.projects.join('\n') : '',
        certifications: Array.isArray(extracted.certifications)
          ? extracted.certifications.join('\n')
          : '',
      });
      setStatus({ message: data.message || 'Resume details extracted.', isError: false });
      toast.success('Resume details extracted. Review them before applying.');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not extract resume details.';
      setStatus({ message: msg, isError: true });
      toast.error(msg);
    } finally {
      setIsExtracting(false);
    }
  };

  const handleApply = () => {
    if (!reviewData) return;
    onApplyDetails({
      name: reviewData.name.trim(),
      education: reviewData.education.trim(),
      skills: reviewData.skills.trim(),
      projects: reviewData.projects.trim(),
      certifications: reviewData.certifications.trim(),
    });
    setReviewData(null);
    setStatus({
      message:
        'Reviewed details added to your profile. Add your interests, then generate your career plan.',
      isError: false,
    });
    toast.success('Reviewed resume details added to your profile form.');
  };

  return (
    <section
      aria-labelledby="resume-upload-heading"
      className="surface-card rounded-2xl p-6 sm:p-7"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <span className="font-mono-num text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--accent-text)]">
            Optional step
          </span>
          <h2
            id="resume-upload-heading"
            className="mt-1 font-display text-xl font-bold text-[var(--ink)]"
          >
            Resume Upload
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)] max-w-2xl">
            Upload a PDF up to 5 MB to pre-fill profile details. Your file is processed for
            extraction only and is never retained or made public.
          </p>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) handleFileSelect(dropped);
        }}
        onClick={() => fileInputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        aria-label="Choose a PDF resume file"
        className={`mt-5 flex flex-col sm:flex-row items-center justify-between gap-4 rounded-xl border border-dashed px-5 py-5 transition-colors cursor-pointer ${
          isDragging
            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
            : 'border-[var(--border-strong)] bg-[var(--bg-subtle)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)]/50'
        }`}
      >
        <input
          ref={fileInputRef}
          id="resume-file"
          type="file"
          accept=".pdf,application/pdf"
          className="sr-only"
          onChange={(e) => handleFileSelect(e.target.files?.[0] || null)}
        />
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--bg-surface)] border border-[var(--border)] text-[var(--accent)] shadow-[var(--shadow-sm)]">
            {selectedFile ? <FileText className="h-5 w-5" /> : <UploadCloud className="h-5 w-5" />}
          </div>
          <div className="text-left">
            <p className="text-sm font-semibold text-[var(--ink)]">
              {selectedFile ? selectedFile.name : 'Click to upload or drag and drop a PDF resume'}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {selectedFile
                ? `${(selectedFile.size / 1024).toFixed(1)} KB · PDF document`
                : 'Selectable-text PDF only · Maximum 5 MB'}
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={isExtracting}
          onClick={(e) => {
            e.stopPropagation();
            handleExtract();
          }}
          className="btn-primary shrink-0 w-full sm:w-auto"
        >
          {isExtracting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Extracting…
            </>
          ) : (
            <>
              <Sparkles className="h-4 w-4" />
              Extract Resume Details
            </>
          )}
        </button>
      </div>

      {/* Status message */}
      {status.message && (
        <p
          role="status"
          aria-live="polite"
          className={`mt-3 flex items-center gap-2 text-sm ${
            status.isError ? 'text-[var(--danger)]' : 'text-[var(--success)]'
          }`}
        >
          {status.isError ? (
            <AlertCircle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          )}
          <span>{status.message}</span>
        </p>
      )}

      {/* Review extracted fields */}
      <AnimatePresence>
        {reviewData && (
          <motion.div
            id="resume-review"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--bg-subtle)] p-5"
          >
            <h3 className="font-display text-base font-bold text-[var(--ink)]">
              Review and edit extracted details
            </h3>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Student name
                </span>
                <input
                  type="text"
                  className="control-input"
                  value={reviewData.name}
                  onChange={(e) => setReviewData((prev) => ({ ...prev, name: e.target.value }))}
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">Education</span>
                <input
                  type="text"
                  className="control-input"
                  value={reviewData.education}
                  onChange={(e) =>
                    setReviewData((prev) => ({ ...prev, education: e.target.value }))
                  }
                />
              </label>
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Technical skills (comma-separated)
                </span>
                <input
                  type="text"
                  className="control-input"
                  value={reviewData.skills}
                  onChange={(e) => setReviewData((prev) => ({ ...prev, skills: e.target.value }))}
                />
              </label>
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Projects (one per line)
                </span>
                <textarea
                  rows={3}
                  className="control-input resize-y"
                  value={reviewData.projects}
                  onChange={(e) =>
                    setReviewData((prev) => ({ ...prev, projects: e.target.value }))
                  }
                />
              </label>
              <label className="block space-y-1.5 sm:col-span-2">
                <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                  Certifications (one per line)
                </span>
                <textarea
                  rows={2}
                  className="control-input resize-y"
                  value={reviewData.certifications}
                  onChange={(e) =>
                    setReviewData((prev) => ({ ...prev, certifications: e.target.value }))
                  }
                />
              </label>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-xs text-[var(--ink-muted)]">
                Interests are not extracted automatically — enter them in your profile below.
              </p>
              <button type="button" onClick={handleApply} className="btn-primary shrink-0">
                Use Reviewed Details in Profile
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}

