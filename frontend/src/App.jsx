import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, MessageSquare } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import {
  analyzeProfile,
  fetchApplications,
  fetchChatHistory,
  fetchLearningProgress,
  fetchSavedJobs,
} from './lib/api';
import { ACTIVE_PROFILE_SESSION_KEY } from './lib/format';
import { ThemeProvider, useTheme } from './lib/theme';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { WelcomeHero } from './components/WelcomeHero';
import { ResumeUploadSection } from './components/ResumeUploadSection';
import { ProfileForm } from './components/ProfileForm';
import { CareerMatchSection } from './components/CareerMatchSection';
import { SummaryCardsGrid } from './components/SummaryCardsGrid';
import { LearningDashboardSection } from './components/LearningDashboardSection';
import { JobOpportunitiesSection } from './components/JobOpportunitiesSection';
import { TrackingSections } from './components/TrackingSections';
import { ChatSection } from './components/ChatSection';

const EMPTY_PROFILE = {
  name: '',
  education: '',
  skills: '',
  interests: '',
  projects: '',
  certifications: '',
};

function ThemedToaster() {
  const { theme } = useTheme();
  return (
    <Toaster
      theme={theme}
      position="bottom-right"
      richColors
      closeButton
      toastOptions={{
        style: {
          fontFamily: 'var(--font-sans)',
          borderRadius: '12px',
        },
      }}
    />
  );
}

function CareerWorkspace() {
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [analysis, setAnalysis] = useState(null);
  const [chatHistory, setChatHistory] = useState([]);
  const [learningProgress, setLearningProgress] = useState(null);
  const [progressError, setProgressError] = useState(null);

  const [applications, setApplications] = useState([]);
  const [applicationsLoading, setApplicationsLoading] = useState(false);
  const [applicationsError, setApplicationsError] = useState('');
  const [savedJobs, setSavedJobs] = useState([]);
  const [savedJobsLoading, setSavedJobsLoading] = useState(false);
  const [savedJobsError, setSavedJobsError] = useState('');

  const [liveJobStat, setLiveJobStat] = useState({
    value: '—',
    label: 'Live job opportunities',
  });

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitLabel, setSubmitLabel] = useState('Generate my career plan');
  const [bannerError, setBannerError] = useState('');
  const [bannerWarning, setBannerWarning] = useState('');

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('welcome');
  const [searchQuery, setSearchQuery] = useState('');
  const [externalJobQuery, setExternalJobQuery] = useState('');

  const interestsRef = useRef(null);
  const resultsRef = useRef(null);

  const savedJobIds = useMemo(
    () => new Set(savedJobs.map((j) => String(j.job_id))),
    [savedJobs]
  );

  const loadApplications = useCallback(async (profileId) => {
    setApplicationsLoading(true);
    setApplicationsError('');
    try {
      const result = await fetchApplications(profileId);
      setApplications(result.applications);
    } catch (error) {
      setApplicationsError(
        error instanceof Error ? error.message : 'Could not load saved applications.'
      );
    } finally {
      setApplicationsLoading(false);
    }
  }, []);

  const loadSavedJobs = useCallback(async (profileId) => {
    setSavedJobsLoading(true);
    setSavedJobsError('');
    try {
      const result = await fetchSavedJobs(profileId);
      setSavedJobs(result.saved_jobs);
    } catch (error) {
      setSavedJobsError(error instanceof Error ? error.message : 'Could not load saved jobs.');
    } finally {
      setSavedJobsLoading(false);
    }
  }, []);//this is the small change 

  const hydrateAnalysis = useCallback(
    async (data, history = []) => {
      let progress;
      let err = null;
      try {
        progress = await fetchLearningProgress(data.profile_id);
      } catch (error) {
        err =
          error instanceof Error
            ? `Could not load saved learning progress: ${error.message}`
            : 'Could not load saved learning progress.';
        const roadmap = Array.isArray(data.learning_roadmap) ? data.learning_roadmap : [];
        progress = {
          tasks: roadmap.map((task, index) => ({ index, task, completed: false })),
        };
      }
      setLearningProgress(progress);
      setProgressError(err);
      setChatHistory(history);
      setAnalysis(data);
      await Promise.all([loadApplications(data.profile_id), loadSavedJobs(data.profile_id)]);
    },
    [loadApplications, loadSavedJobs]
  );

  // Restore active profile from sessionStorage on initial mount
  useEffect(() => {
    let savedSession;
    try {
      const serialized = window.sessionStorage.getItem(ACTIVE_PROFILE_SESSION_KEY);
      if (!serialized) return;
      savedSession = JSON.parse(serialized);
    } catch {
      setBannerError("Could not restore this tab's CareerSkill AI session.");
      return;
    }

    const savedProfile = savedSession?.profile;
    const savedAnalysis = savedSession?.analysis;
    if (
      !savedSession ||
      !Number.isSafeInteger(savedSession.profile_id) ||
      savedSession.profile_id <= 0 ||
      !savedProfile ||
      !['name', 'education', 'skills', 'interests'].every(
        (field) => typeof savedProfile[field] === 'string'
      ) ||
      !savedAnalysis ||
      typeof savedAnalysis !== 'object' ||
      Array.isArray(savedAnalysis)
    ) {
      setBannerError('The saved tab session is incomplete. Please analyze your profile again.');
      return;
    }

    (async () => {
      setIsSubmitting(true);
      setSubmitLabel('Restoring your plan…');
      let history = [];
      let historyErr = null;
      try {
        history = await fetchChatHistory(savedSession.profile_id);
      } catch (error) {
        historyErr =
          error instanceof Error ? error.message : 'Could not load saved chat history.';
      }

      try {
        const nextProfile = {
          name: savedProfile.name,
          education: savedProfile.education,
          skills: savedProfile.skills,
          interests: savedProfile.interests,
          projects: typeof savedProfile.projects === 'string' ? savedProfile.projects : '',
          certifications:
            typeof savedProfile.certifications === 'string' ? savedProfile.certifications : '',
        };
        setProfile(nextProfile);
        await hydrateAnalysis({ ...savedAnalysis, profile_id: savedSession.profile_id }, history);
        if (historyErr) {
          setBannerWarning(`Chat history could not be restored: ${historyErr}`);
        }
      } catch (error) {
        setBannerError(
          error instanceof Error
            ? error.message
            : 'Could not restore your active CareerSkill AI session.'
        );
      } finally {
        setIsSubmitting(false);
        setSubmitLabel('Generate my career plan');
      }
    })();
  }, [hydrateAnalysis]);

  // Escape closes mobile nav
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape' && mobileNavOpen) {
        setMobileNavOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const handleAnalyzeSubmit = async (e) => {
    e.preventDefault();
    setBannerError('');
    setBannerWarning('');
    setIsSubmitting(true);
    setSubmitLabel('Building your plan…');

    const payload = {
      name: profile.name.trim(),
      education: profile.education.trim(),
      skills: profile.skills.trim(),
      interests: profile.interests.trim(),
      projects: profile.projects.trim(),
      certifications: profile.certifications.trim(),
    };

    try {
      const data = await analyzeProfile(payload);
      try {
        window.sessionStorage.setItem(
          ACTIVE_PROFILE_SESSION_KEY,
          JSON.stringify({
            profile_id: data.profile_id,
            profile: payload,
            analysis: data,
          })
        );
      } catch {
        setBannerWarning(
          'This profile could not be saved to the current browser session, so it will not automatically restore after refresh.'
        );
      }
      await hydrateAnalysis(data, []);
      toast.success('Your personalized career plan is ready.');
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : 'Unable to connect to the server. Please try again.';
      setBannerError(msg);
      toast.error(msg);
    } finally {
      setIsSubmitting(false);
      setSubmitLabel('Generate my career plan');
    }
  };

  const handleLogout = () => {
    try {
      window.sessionStorage.removeItem(ACTIVE_PROFILE_SESSION_KEY);
    } catch {
      // ignore
    }
    setProfile(EMPTY_PROFILE);
    setAnalysis(null);
    setChatHistory([]);
    setLearningProgress(null);
    setProgressError(null);
    setApplications([]);
    setSavedJobs([]);
    setBannerError('');
    setBannerWarning('');
    setLiveJobStat({ value: '—', label: 'Live job opportunities' });
    setActiveSection('welcome');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast("This tab's active profile was cleared. Your saved profile data remains intact.");
  };

  const handleApplyResume = (details) => {
    setProfile((prev) => ({
      ...prev,
      name: details.name,
      education: details.education,
      skills: details.skills,
      projects: details.projects,
      certifications: details.certifications,
    }));
    window.setTimeout(() => {
      interestsRef.current?.focus();
    }, 60);
  };

  const handleNotificationClick = () => {
    const recentActivity = document.getElementById('recent-activity');
    if (recentActivity) {
      recentActivity.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    toast('Create a career plan first to see your recent learning activity.');
    document.getElementById('profile-builder')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const handleGlobalSearch = (e) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    const q = raw.toLocaleLowerCase();
    if (!q) {
      toast.error('Enter a job, course, or skill to search.');
      return;
    }
    if (!analysis) {
      toast('Create a career plan first to search your recommendations and live jobs.');
      document.getElementById('career-form')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return;
    }
    const searchableCards = resultsRef.current?.querySelectorAll(
      '.career-match-card, .result-card, .language-progress-card, .learning-session-card, .job-card'
    );
    const match = searchableCards
      ? Array.from(searchableCards).find((card) =>
          card.textContent.toLocaleLowerCase().includes(q)
        )
      : null;

    if (match) {
      match.scrollIntoView({ behavior: 'smooth', block: 'center' });
      match.classList.remove('search-highlight');
      window.requestAnimationFrame(() => {
        match.classList.add('search-highlight');
      });
      window.setTimeout(() => {
        match.classList.remove('search-highlight');
      }, 2800);
      return;
    }

    setExternalJobQuery(raw);
    document.getElementById('job-opportunities')?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <Header
        studentName={analysis ? profile.name || analysis.name : ''}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        onSearchSubmit={handleGlobalSearch}
        onNotificationClick={handleNotificationClick}
        onLogout={handleLogout}
        mobileNavOpen={mobileNavOpen}
        onToggleMobileNav={() => setMobileNavOpen((prev) => !prev)}
      />

      <div className="mx-auto flex w-full max-w-[1600px] flex-1">
        <Sidebar
          hasAnalysis={Boolean(analysis)}
          activeSection={activeSection}
          onNavigate={setActiveSection}
          onLogout={handleLogout}
          mobileOpen={mobileNavOpen}
          onClose={() => setMobileNavOpen(false)}
        />

        <main className="flex-1 min-w-0 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          <div className="mx-auto max-w-[1200px] space-y-6">
            <WelcomeHero
              analysis={analysis}
              profileName={profile.name}
              learningProgress={learningProgress}
              progressError={progressError}
            />

            <ResumeUploadSection onApplyDetails={handleApplyResume} />

            <ProfileForm
              profile={profile}
              onChange={setProfile}
              onSubmit={handleAnalyzeSubmit}
              isSubmitting={isSubmitting}
              submitLabel={submitLabel}
              interestsRef={interestsRef}
            />

            {/* Status Banners */}
            {bannerError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[var(--danger-border)] bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{bannerError}</span>
              </div>
            )}

            {bannerWarning && (
              <div
                role="status"
                className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-[var(--warning-soft)] px-4 py-3 text-sm text-[var(--warning)]"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{bannerWarning}</span>
              </div>
            )}

            {/* Analysis Results */}
            <AnimatePresence mode="wait">
              {analysis && (
                <motion.div
                  key={analysis.profile_id}
                  ref={resultsRef}
                  id="result"
                  aria-label="Career analysis results"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-8 pt-2"
                >
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--success-border)] bg-[var(--success-soft)] px-4 py-3 text-sm font-medium text-[var(--success)]">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{analysis.message}</span>
                  </div>

                  <CareerMatchSection matches={analysis.career_matches} />

                  <SummaryCardsGrid
                    analysis={analysis}
                    learningProgress={learningProgress}
                    progressError={progressError}
                    onProgressChange={setLearningProgress}
                  />

                  <LearningDashboardSection
                    analysis={analysis}
                    profileId={analysis.profile_id}
                    roadmapProgress={learningProgress}
                    liveJobStat={liveJobStat}
                  />

                  <JobOpportunitiesSection
                    analysis={analysis}
                    savedJobIds={savedJobIds}
                    externalQuery={externalJobQuery}
                    onClearExternalQuery={() => setExternalJobQuery('')}
                    onSavedJobsChange={() => loadSavedJobs(analysis.profile_id)}
                    onApplicationsChange={() => loadApplications(analysis.profile_id)}
                    onStatUpdate={setLiveJobStat}
                  />

                  <TrackingSections
                    profileId={analysis.profile_id}
                    applications={applications}
                    applicationsLoading={applicationsLoading}
                    applicationsError={applicationsError}
                    savedJobs={savedJobs}
                    savedJobsLoading={savedJobsLoading}
                    savedJobsError={savedJobsError}
                    onSavedJobsChange={() => loadSavedJobs(analysis.profile_id)}
                  />

                  <ChatSection
                    profile={profile}
                    profileId={analysis.profile_id}
                    initialHistory={chatHistory}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>
      </div>

      {/* Floating AI chat shortcut */}
      <AnimatePresence>
        {analysis && (
          <motion.a
            href="#career-chat"
            initial={{ opacity: 0, y: 16, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.92 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Ask the AI career guide"
            className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--ink-on-accent)] shadow-[var(--shadow-lg)] transition-transform hover:scale-[1.03] active:scale-[0.98]"
          >
            <MessageSquare className="h-4 w-4" />
            <span className="hidden sm:inline">Ask CareerSkill AI</span>
          </motion.a>
        )}
      </AnimatePresence>

      <ThemedToaster />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <CareerWorkspace />
      </MotionConfig>
    </ThemeProvider>
  );
}
