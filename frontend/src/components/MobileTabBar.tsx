import { NavLink } from "react-router-dom";
import { Compass, User, LogIn } from "lucide-react";
import { useAuth } from "../lib/auth";

// Bottom tab bar shown only on small screens for the people portal.
export default function MobileTabBar() {
  const { user } = useAuth();
  const items = [
    { to: "/discover", label: "Discover", icon: Compass, end: true },
    { to: "/account", label: "My Account", icon: User },
    ...(user ? [] : [{ to: "/login/customer", label: "Sign in", icon: LogIn }]),
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-700 dark:bg-slate-900/95 md:hidden">
      <div className="mx-auto flex max-w-md">
        {items.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${isActive ? "text-brand-600 dark:text-brand-400" : "text-slate-500 dark:text-slate-400"}`}>
            <n.icon size={20} /> {n.label}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
