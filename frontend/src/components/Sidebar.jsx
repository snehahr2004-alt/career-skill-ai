import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  BarChart3,
  Bookmark,
  BookOpen,
  Briefcase,
  CheckCircle2,
  Compass,
  FileText,
  LayoutDashboard,
  LogOut,
  Map,
  MessageSquare,
  UserCircle2,
  X,
} from 'lucide-react';

const WORKSPACE_LINKS = [
  { id: 'welcome', label: 'Dashboard', href: '#welcome', icon: LayoutDashboard },
  { id: 'profile-builder', label: 'Student profile', href: '#profile-builder', icon: UserCircle2 },
  { id: 'resume-upload-heading', label: 'Resume upload', href: '#resume-upload-heading', icon: FileText },
];

const GROWTH_LINKS = [
  { id: 'career-matches', label: 'Career analysis', href: '#career-matches', icon: Compass },
  { id: 'learning-roadmap', label: 'Learning roadmap', href: '#learning-roadmap', icon: Map },
  { id: 'learning-dashboard', label: 'Learning progress', href: '#learning-dashboard', icon: BarChart3 },
  { id: 'recommended-courses', label: 'Recommended courses', href: '#recommended-courses', icon: BookOpen },
];

const OPPORTUNITY_LINKS = [
  { id: 'job-opportunities', label: 'Job opportunities', href: '#job-opportunities', icon: Briefcase },
  { id: 'my-applications', label: 'My applications', href: '#my-applications', icon: CheckCircle2 },
  { id: 'saved-jobs', label: 'Saved jobs', href: '#saved-jobs', icon: Bookmark },
  { id: 'career-chat', label: 'AI chatbot', href: '#career-chat', icon: MessageSquare },
];

function NavItem({ item, activeSection, onNavigate }) {
  const Icon = item.icon;
  const isActive = activeSection === item.id;
  return (
    <a
      href={item.href}
      onClick={() => onNavigate(item.id)}
      className={`relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px] font-medium transition-colors ${
        isActive
          ? 'text-[var(--accent-text)]'
          : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink)]'
      }`}
    >
      {isActive && (
        <motion.span
          layoutId="sidebar-active-pill"
          transition={{ type: 'spring', stiffness: 420, damping: 36 }}
          className="absolute inset-0 rounded-lg bg-[var(--bg-active)] border border-[var(--border-subtle)]"
          aria-hidden="true"
        />
      )}
      <Icon
        className={`relative z-10 h-4 w-4 shrink-0 ${
          isActive ? 'text-[var(--accent)]' : 'text-[var(--ink-faint)]'
        }`}
        strokeWidth={isActive ? 2.2 : 1.9}
      />
      <span className="relative z-10 truncate">{item.label}</span>
    </a>
  );
}

function SidebarContent({
  hasAnalysis,
  activeSection,
  onNavigate,
  onLogout,
  showClose,
  onClose,
}) {
  return (
    <div className="flex h-full flex-col gap-5 p-4">
      {showClose && (
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <span className="font-display text-sm font-bold text-[var(--ink)]">Navigation</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <nav className="flex flex-col gap-1" aria-label="Main navigation">
        <span className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--ink-faint)]">
          Workspace
        </span>
        {WORKSPACE_LINKS.map((item) => (
          <NavItem
            key={item.id}
            item={item}
            activeSection={activeSection}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      {hasAnalysis && (
        <nav className="flex flex-col gap-1" aria-label="Analysis modules">
          <span className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--ink-faint)]">
            Career growth
          </span>
          {GROWTH_LINKS.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              activeSection={activeSection}
              onNavigate={onNavigate}
            />
          ))}

          <span className="px-3 pt-4 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--ink-faint)]">
            Opportunities
          </span>
          {OPPORTUNITY_LINKS.map((item) => (
            <NavItem
              key={item.id}
              item={item}
              activeSection={activeSection}
              onNavigate={onNavigate}
            />
          ))}
        </nav>
      )}

      <div className="mt-auto flex flex-col gap-3">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] p-3.5 shadow-[var(--shadow-sm)]">
          <span className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.09em] text-[var(--accent-text)]">
            {hasAnalysis ? 'Plan active' : 'Next step'}
          </span>
          <strong className="mt-1.5 block font-display text-[13.5px] font-semibold text-[var(--ink)]">
            {hasAnalysis ? 'Your plan is ready' : 'Start with your profile'}
          </strong>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-muted)]">
            {hasAnalysis
              ? 'Explore matches, skill gaps, roadmap, and live opportunities.'
              : 'Add your skills and interests to get grounded recommendations.'}
          </p>
          <a
            href={hasAnalysis ? '#career-matches' : '#profile-builder'}
            onClick={() => onNavigate(hasAnalysis ? 'career-matches' : 'profile-builder')}
            className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-text)] transition-opacity hover:opacity-80"
          >
            {hasAnalysis ? 'Review your career plan' : 'Build your profile'}
            <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[var(--ink-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Log out</span>
        </button>

        <p className="px-3 text-[11px] text-[var(--ink-faint)]">
          Personalized insights · Live roles
        </p>
      </div>
    </div>
  );
}

export function Sidebar({ hasAnalysis, activeSection, onNavigate, onLogout, mobileOpen, onClose }) {
  return (
    <>
      {/* Desktop rail */}
      <aside
        id="app-sidebar"
        aria-label="Career workspace navigation"
        className="hidden lg:block w-[252px] shrink-0 border-r border-[var(--border)] bg-[var(--bg-sidebar)] sticky top-16 h-[calc(100vh-4rem)] overflow-y-auto"
      >
        <SidebarContent
          hasAnalysis={hasAnalysis}
          activeSection={activeSection}
          onNavigate={onNavigate}
          onLogout={onLogout}
          showClose={false}
        />
      </aside>

      {/* Mobile slide-over drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={onClose}
              className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
              aria-hidden="true"
            />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
              aria-label="Mobile career workspace navigation"
              className="fixed inset-y-0 left-0 z-50 w-[280px] max-w-[85vw] overflow-y-auto border-r border-[var(--border)] bg-[var(--bg-sidebar)] shadow-[var(--shadow-lg)] lg:hidden"
            >
              <SidebarContent
                hasAnalysis={hasAnalysis}
                activeSection={activeSection}
                onNavigate={(id) => {
                  onNavigate(id);
                  onClose();
                }}
                onLogout={() => {
                  onClose();
                  onLogout();
                }}
                showClose
                onClose={onClose}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
