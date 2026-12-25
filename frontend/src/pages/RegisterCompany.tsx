import { Link } from "react-router-dom";
import { Building2, ArrowLeft, Mail } from "lucide-react";

// Company (platform staff) accounts are provisioned by the super admin —
// there is intentionally no public self-registration for them.
export default function RegisterCompany() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="card animate-fade-up w-full max-w-md p-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-900/40">
          <Building2 size={26} />
        </div>
        <h1 className="text-xl font-bold">Company accounts</h1>
        <p className="mt-2 text-sm text-slate-500">
          Platform admin and employee accounts are created by the super administrator
          for security. If you need access, contact the platform team.
        </p>
        <a href="mailto:admin@platform.com" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200">
          <Mail size={15} /> admin@platform.com
        </a>
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Link to="/login/admin" className="font-medium text-brand-600 hover:underline">Company sign in</Link>
          <Link to="/" className="flex items-center gap-1 text-slate-500 hover:text-slate-700"><ArrowLeft size={14} /> Home</Link>
        </div>
      </div>
    </div>
  );
}
