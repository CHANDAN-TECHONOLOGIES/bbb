import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { LogOut } from "lucide-react";
import ThemeToggle from "../components/ThemeToggle";

export interface NavItem { to: string; label: string; icon: any; end?: boolean }

export default function DashboardLayout({ title, nav, portal }: {
  title: string; nav: NavItem[]; portal: string;
}) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const doLogout = () => { logout(); navigate("/"); };

  return (
    <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
      <aside className="flex w-16 flex-col border-r border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 md:w-60">
        <div className="border-b border-slate-100 px-3 py-4 md:px-5 dark:border-slate-800">
          <p className="hidden text-sm font-bold text-brand-700 md:block">{title}</p>
          <p className="hidden text-xs text-slate-400 md:block">{portal}</p>
          <p className="text-sm font-bold text-brand-700 md:hidden">{title.slice(0, 2)}</p>
        </div>
        <nav className="flex-1 space-y-1 p-2 md:p-3">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} title={n.label}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? "bg-brand-50 text-brand-700 dark:bg-brand-900/30 dark:text-brand-300" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"}`}>
              <n.icon size={18} className="shrink-0" /> <span className="hidden md:inline">{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-100 p-2 md:p-3 dark:border-slate-800">
          <div className="mb-2 hidden px-3 text-xs text-slate-500 md:block dark:text-slate-400">
            <p className="font-medium text-slate-700 dark:text-slate-200">{user?.full_name}</p>
            <p>{user?.email}</p>
          </div>
          <button onClick={doLogout} title="Sign out" className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
            <LogOut size={18} className="shrink-0" /> <span className="hidden md:inline">Sign out</span>
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto p-4 pb-20 md:p-8 md:pb-8">
        <div className="mb-4 flex justify-end"><ThemeToggle /></div>
        <Outlet />
      </main>
    </div>
  );
}
