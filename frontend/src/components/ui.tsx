import { ReactNode } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex items-start justify-between">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions}
    </div>
  );
}

const STAT_TONES: Record<string, string> = {
  brand: "from-brand-500 to-indigo-500",
  emerald: "from-emerald-500 to-teal-500",
  amber: "from-amber-500 to-orange-500",
  rose: "from-rose-500 to-pink-500",
  sky: "from-sky-500 to-cyan-500",
  violet: "from-violet-500 to-purple-500",
};

export function StatCard({ label, value, hint, icon, tone = "brand" }: {
  label: string; value: ReactNode; hint?: string; icon?: ReactNode; tone?: string;
}) {
  return (
    <div className="card group relative overflow-hidden p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <div className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br ${STAT_TONES[tone] || STAT_TONES.brand} opacity-10 blur-xl transition group-hover:opacity-25`} />
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
          {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
        </div>
        {icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${STAT_TONES[tone] || STAT_TONES.brand} text-white shadow-sm`}>
            {icon}
          </div>
        )}
      </div>
    </div>
  );
}

export function Badge({ children, color = "slate" }: { children: ReactNode; color?: string }) {
  const colors: Record<string, string> = {
    slate: "bg-slate-100 text-slate-700", green: "bg-emerald-100 text-emerald-700",
    red: "bg-red-100 text-red-700", amber: "bg-amber-100 text-amber-700",
    blue: "bg-sky-100 text-sky-700", brand: "bg-brand-100 text-brand-700",
  };
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${colors[color] || colors.slate}`}>{children}</span>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="card overflow-x-auto">
      <table className="w-full">
        <thead className="border-b border-slate-200 bg-slate-50">
          <tr>{head.map((h) => <th key={h} className="th">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

export function Spinner() {
  return <div className="flex justify-center py-16"><div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" /></div>;
}

export function statusColor(s: string): string {
  return { active: "green", paid: "green", completed: "green", confirmed: "blue",
    pending: "amber", trialing: "amber", placed: "amber", suspended: "red",
    rejected: "red", cancelled: "red", failed: "red", expired: "red" }[s] || "slate";
}
