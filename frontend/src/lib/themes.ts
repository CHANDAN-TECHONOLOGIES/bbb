// Per-category visual themes — different look per business type.
export interface Theme {
  emoji: string;
  gradient: string;   // tailwind gradient classes for hero/card fallback
  chip: string;       // small badge color
}

export const CATEGORY_THEMES: Record<string, Theme> = {
  hotels:      { emoji: "🏨", gradient: "from-amber-500 to-orange-600",   chip: "bg-amber-100 text-amber-800" },
  restaurants: { emoji: "🍽️", gradient: "from-rose-500 to-red-600",      chip: "bg-rose-100 text-rose-800" },
  grocery:     { emoji: "🛒", gradient: "from-emerald-500 to-green-700", chip: "bg-emerald-100 text-emerald-800" },
  retail:      { emoji: "🏪", gradient: "from-sky-500 to-blue-700",      chip: "bg-sky-100 text-sky-800" },
  salons:      { emoji: "💇", gradient: "from-fuchsia-500 to-pink-600",  chip: "bg-fuchsia-100 text-fuchsia-800" },
  gyms:        { emoji: "🏋️", gradient: "from-slate-600 to-slate-900",   chip: "bg-slate-200 text-slate-800" },
  clinics:     { emoji: "🩺", gradient: "from-teal-500 to-cyan-700",     chip: "bg-teal-100 text-teal-800" },
  coaching:    { emoji: "📚", gradient: "from-violet-500 to-purple-700", chip: "bg-violet-100 text-violet-800" },
};

export const DEFAULT_THEME: Theme = { emoji: "🏪", gradient: "from-brand-500 to-brand-700", chip: "bg-brand-100 text-brand-800" };

export function themeFor(slug?: string | null): Theme {
  return (slug && CATEGORY_THEMES[slug]) || DEFAULT_THEME;
}
