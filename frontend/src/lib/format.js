export const ACTIVE_PROFILE_SESSION_KEY = 'careerskillAI.activeProfile';

const SKILL_DISPLAY_NAMES = {
  css: 'CSS',
  html: 'HTML',
  javascript: 'JavaScript',
  python: 'Python',
  sql: 'SQL',
  git: 'Git',
  react: 'React',
  'machine learning': 'Machine Learning',
  'ui ux': 'UI/UX',
};

export function formatSkillName(skill) {
  if (typeof skill !== 'string') return '';
  const normalized = skill.trim().toLowerCase().replace(/\s+/g, ' ');
  if (Object.prototype.hasOwnProperty.call(SKILL_DISPLAY_NAMES, normalized)) {
    return SKILL_DISPLAY_NAMES[normalized];
  }
  return normalized.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function formatHours(minutes) {
  const numeric = Number(minutes) || 0;
  return `${(numeric / 60).toFixed(2)} hrs`;
}

export function localDateISO() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

export function formatComparison(comparison) {
  if (!comparison) return '';
  if (comparison.previous_minutes === 0) {
    return comparison.change_minutes > 0
      ? 'Study time recorded; none was logged in the previous period.'
      : 'No study time recorded in either period.';
  }
  const difference = Math.abs(comparison.change_minutes);
  const direction =
    comparison.change_minutes > 0
      ? 'Up'
      : comparison.change_minutes < 0
        ? 'Down'
        : 'No change';
  const changeText = comparison.change_minutes === 0 ? '' : ` by ${formatHours(difference)}`;
  const pctText =
    comparison.change_percentage === null || comparison.change_percentage === undefined
      ? ''
      : ` (${Math.abs(comparison.change_percentage)}%)`;
  return `${direction}${changeText}${pctText} compared with the previous period.`;
}

export function getInitials(name) {
  const clean = (name || '').trim();
  if (!clean) return 'CS';
  return (
    clean
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'CS'
  );
}
