import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Moon,
  Search,
  Sun,
  Terminal,
  User,
  X,
} from "lucide-react";
import { useTheme } from "../lib/theme";
import { getInitials } from "../lib/format";

export function Header({
  studentName,
  searchQuery,
  onSearchQueryChange,
  onSearchSubmit,
  onNotificationClick,
  onLogout,
  mobileNavOpen,
  onToggleMobileNav,
}) {
  const { theme, toggleTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const displayName = studentName || "Student profile";
  const initials = getInitials(studentName);

  return (
    <header
      className="sticky top-0 z-40 h-16 border-b border-[var(--border)] backdrop-blur-md transition-colors"
      style={{ backgroundColor: "var(--bg-header)" }}
    >
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-3 px-4 sm:px-6">
        {/* Left: mobile menu + brand */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleMobileNav}
            aria-label={
              mobileNavOpen ? "Close navigation menu" : "Open navigation menu"
            }
            aria-controls="app-sidebar"
            aria-expanded={mobileNavOpen}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink)] lg:hidden"
          >
            {mobileNavOpen ? (
              <X className="h-4 w-4" />
            ) : (
              <Menu className="h-4 w-4" />
            )}
          </button>

          <a
            href="#welcome"
            className="flex items-center gap-2.5 rounded-lg py-1 pr-2 transition-opacity hover:opacity-90"
            aria-label="CareerSkill AI home"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--bg-terminal)] text-[#38bdf8] border border-[var(--border)] shadow-sm">
              <Terminal className="h-4 w-4" strokeWidth={2.2} />
            </span>
            <span className="hidden sm:flex flex-col leading-tight">
              <strong className="font-display text-sm font-bold tracking-tight text-[var(--ink)]">
                CareerSkill AI
              </strong>
              <span className="text-[11px] text-[var(--ink-muted)]">
                Student career studio
              </span>
            </span>
          </a>
        </div>

        {/* Center: global search */}
        <form
          onSubmit={onSearchSubmit}
          role="search"
          className="hidden md:flex flex-1 max-w-md items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] pl-3 pr-1.5 py-1 shadow-[var(--shadow-sm)] transition-all focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]"
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-faint)]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search jobs, courses, or skills..."
            aria-label="Search jobs, courses, and skills"
            className="w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:outline-none"
          />
          <button
            type="submit"
            className="shrink-0 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-text)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--ink-on-accent)] cursor-pointer"
          >
            Search
          </button>
        </form>

        {/* Right: actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Theme toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--ink)] active:scale-95 cursor-pointer"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ opacity: 0, rotate: -35, scale: 0.75 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 35, scale: 0.75 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="flex items-center justify-center"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-700" />
                )}
              </motion.span>
            </AnimatePresence>
          </button>

          {/* Activity notification */}
          <button
            type="button"
            onClick={onNotificationClick}
            aria-label="Open recent learning activity"
            title="Recent learning activity"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-all hover:border-[var(--border-strong)] hover:text-[var(--ink)] active:scale-95 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
          </button>

          {/* Profile dropdown */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="profile-menu"
              className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] pl-1.5 pr-2.5 py-1 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--accent-soft)] font-mono-num text-[11px] font-semibold text-[var(--accent-text)]">
                {initials}
              </span>
              <span className="hidden sm:inline max-w-[130px] truncate text-[13px]">
                {displayName}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-[var(--ink-faint)] transition-transform duration-150 ${
                  menuOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  id="profile-menu"
                  initial={{ opacity: 0, y: 6, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 4, scale: 0.97 }}
                  transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  className="absolute right-0 mt-2 w-56 origin-top-right rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-lg)] z-50"
                >
                  <div className="px-2.5 py-2 border-b border-[var(--border-subtle)] mb-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--ink-faint)]">
                      Career profile
                    </p>
                    <p className="mt-0.5 truncate text-sm font-medium text-[var(--ink)]">
                      {displayName}
                    </p>
                  </div>
                  <a
                    href="#profile-builder"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink)]"
                  >
                    <User className="h-4 w-4 text-[var(--ink-faint)]" />
                    Profile details
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Log out of this tab
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </header>
  );
}
