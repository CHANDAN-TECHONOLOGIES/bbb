import { FormEvent, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Field } from "../components/ui";
import { Building2, Store, Users, ArrowRight, Mail, Lock, MapPin } from "lucide-react";
import { requestGeo } from "../lib/geo";

// Each portal maps to the server-side user types it is allowed to sign in.
const PORTALS = [
  { key: "admin", label: "Company Admin", hint: "Platform staff & super admin", icon: Building2, apiPortal: "admin", tagline: "Manage the entire platform" },
  { key: "business", label: "Business Owner", hint: "Manage your business", icon: Store, apiPortal: "business", tagline: "Dashboard, catalog, orders & staff" },
  { key: "employee", label: "Business Employee", hint: "Your work dashboard", icon: Users, apiPortal: "business", tagline: "Orders, bookings & tasks" },
  { key: "customer", label: "Customer", hint: "Orders, bookings & reviews", icon: Users, apiPortal: "customer", tagline: "Discover, order & pay" },
];
// Backwards-compatible aliases for old ?portal= values.
const ALIASES: Record<string, string> = { company: "admin", person: "customer" };

function homeFor(user: any): string {
  if (user.is_super_admin || user.user_type === "company_admin") return "/company";
  if (user.user_type === "company_employee") return "/company/employee";
  if (user.user_type === "business_owner") return "/business";
  if (user.user_type === "business_employee") return "/business/employee";
  return "/account";
}

export default function Login({ lockedPortal }: { lockedPortal?: string }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const initial = lockedPortal || ALIASES[params.get("portal") || ""] || params.get("portal") || "customer";
  const [portal, setPortal] = useState(PORTALS.some((p) => p.key === initial) ? initial : "customer");
  // On the dedicated business login page, employees sign in here too —
  // owners create employee accounts, so both use the same portal.
  const visiblePortals = lockedPortal === "business"
    ? PORTALS.filter((x) => x.apiPortal === "business")
    : lockedPortal ? PORTALS.filter((x) => x.key === lockedPortal) : PORTALS;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [locating, setLocating] = useState(false);

  const p = PORTALS.find((x) => x.key === portal)!;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const user = await login(email, password, p.apiPortal);
      // Customers: ask for location once at login so "near me" works instantly.
      if (user.user_type === "person" && !localStorage.getItem("bizplatform_geo")) {
        setLocating(true);
        requestGeo(); // non-blocking; Discover falls back gracefully
      }
      navigate(homeFor(user));
    } catch (err: any) {
      setError(err.message || "Login failed");
    } finally { setBusy(false); setLocating(false); }
  };

  return (
    <div className="relative flex min-h-screen">
      {/* Left brand panel */}
      <div className="relative hidden w-1/2 overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-800 lg:block">
        <img
          src="https://images.unsplash.com/photo-1556761175-b413da4baf72?w=1200&q=80&auto=format&fit=crop"
          alt="" className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        {/* Animated floating blobs */}
        <div className="animate-float absolute -left-20 -top-20 h-72 w-72 rounded-full bg-fuchsia-500/30 blur-3xl" />
        <div className="animate-float absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-cyan-400/30 blur-3xl" style={{ animationDelay: "1.5s" }} />
        <div className="animate-gradient absolute inset-0 bg-gradient-to-tr from-transparent via-white/5 to-transparent" />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <span className="text-2xl font-bold">BizPlatform</span>
          <div>
            <h2 className="text-4xl font-extrabold leading-tight">One platform.<br />Every business.</h2>
            <p className="mt-4 max-w-sm text-indigo-100">
              Websites, QR menus, orders, bookings, staff and payments — for hotels, restaurants, salons, gyms and more.
            </p>
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-white/10 px-4 py-1.5 text-sm backdrop-blur">
              <MapPin size={14} /> {p.tagline}
            </p>
          </div>
          <div className="flex gap-6 text-sm text-indigo-200">
            <span>✓ Free 30-day trial</span><span>✓ QR everything</span><span>✓ AI insights</span>
          </div>
        </div>
      </div>

      {/* Right form */}
      <div className="flex flex-1 items-center justify-center bg-slate-50 px-4">
        <div className="card animate-fade-up w-full max-w-md p-8 shadow-xl">
          <h1 className="text-2xl font-bold text-slate-900">{lockedPortal ? p.label : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {lockedPortal ? `Sign in to the ${p.label.toLowerCase()} portal` : "Choose your portal and sign in"}
          </p>

          {!lockedPortal ? (
            <div className="stagger mt-6 grid grid-cols-2 gap-2">
              {PORTALS.map((x) => (
                <button key={x.key} type="button" onClick={() => setPortal(x.key)}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${portal === x.key ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-900/30" : "border-slate-200 hover:border-slate-300 dark:border-slate-700"}`}>
                  <x.icon size={18} className={portal === x.key ? "text-brand-600" : "text-slate-400"} />
                  <span>
                    <span className="block text-sm font-medium dark:text-slate-100">{x.label}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{x.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : visiblePortals.length > 1 ? (
            <div className="stagger mt-6 grid grid-cols-2 gap-2">
              {visiblePortals.map((x) => (
                <button key={x.key} type="button" onClick={() => setPortal(x.key)}
                  className={`flex items-start gap-2 rounded-xl border p-3 text-left transition ${portal === x.key ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:bg-brand-900/30" : "border-slate-200 hover:border-slate-300 dark:border-slate-700"}`}>
                  <x.icon size={18} className={portal === x.key ? "text-brand-600" : "text-slate-400"} />
                  <span>
                    <span className="block text-sm font-medium dark:text-slate-100">{x.label}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{x.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="mt-6 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50 p-3 dark:border-brand-800 dark:bg-brand-900/20">
              <p.icon size={20} className="text-brand-600" />
              <div>
                <p className="text-sm font-semibold dark:text-slate-100">{p.label}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">{p.hint} — {p.tagline}</p>
              </div>
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Email or mobile number">
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-3 text-slate-400" />
                <input className="input !pl-9" type="text" autoComplete="username" required placeholder="you@example.com or +91 98765 43210" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </Field>
            <Field label="Password">
              <div className="relative">
                <Lock size={16} className="absolute left-3 top-3 text-slate-400" />
                <input className="input !pl-9 !pr-16" type={showPass ? "text" : "password"} required placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" onClick={() => setShowPass(!showPass)} className="absolute right-3 top-2.5 text-xs text-brand-600">{showPass ? "Hide" : "Show"}</button>
              </div>
            </Field>
            {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600 dark:bg-red-900/20 dark:text-red-300">{error}</p>}
            <button className="btn-primary w-full !py-2.5" disabled={busy}>
              {busy ? "Signing in…" : locating ? "Getting your location…" : <>Sign in <ArrowRight size={16} /></>}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-slate-500 dark:text-slate-400">
            New business? <Link to="/register-business" className="font-medium text-brand-600 hover:underline">Register here</Link>
            {" · "}New customer? <Link to="/register" className="font-medium text-brand-600 hover:underline">Create account</Link>
          </p>
          <p className="mt-5 text-center text-xs text-slate-400 dark:text-slate-500">
            Secured by industry-standard encryption · 30-day free trial for businesses
          </p>
        </div>
      </div>
    </div>
  );
}
