import { Link } from "react-router-dom";
import { Building2, Store, Users, QrCode, Sparkles, ArrowRight } from "lucide-react";

const CATS = [
  { slug: "hotels", name: "Hotels & Lodges", icon: "🏨" },
  { slug: "restaurants", name: "Restaurants", icon: "🍽️" },
  { slug: "grocery", name: "Grocery", icon: "🛒" },
  { slug: "retail", name: "Retail", icon: "🏪" },
  { slug: "salons", name: "Salons", icon: "💇" },
  { slug: "gyms", name: "Gyms", icon: "🏋️" },
  { slug: "clinics", name: "Clinics", icon: "🩺" },
  { slug: "coaching", name: "Coaching", icon: "📚" },
];

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <span className="text-xl font-bold text-brand-700">BizPlatform</span>
        <nav className="flex items-center gap-3 text-sm">
          <Link to="/discover" className="text-slate-600 hover:text-brand-700">Discover</Link>
          <Link to="/register" className="btn-secondary">Join free</Link>
          <Link to="/login" className="btn-secondary">Sign in</Link>
          <Link to="/register-business" className="btn-primary">List your business</Link>
        </nav>
      </header>

      <section className="relative overflow-hidden">
        <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1600&q=80&auto=format&fit=crop" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/50 to-white" />
        <div className="relative mx-auto max-w-6xl px-6 py-24 text-center">
          <span className="inline-block rounded-full bg-white/15 px-4 py-1 text-sm text-white backdrop-blur">Now with AI-powered insights</span>
          <h1 className="mt-4 text-5xl font-extrabold tracking-tight text-white">
            Run your entire business from one platform
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-indigo-100">
            Websites, QR menus, orders, bookings, payments, staff and AI insights — built for hotels,
            restaurants, salons, gyms, clinics and every local business.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link to="/discover" className="btn bg-white px-6 py-3 text-base font-semibold text-brand-700 hover:bg-indigo-50">Explore businesses <ArrowRight size={18} /></Link>
            <Link to="/register-business" className="btn border border-white/40 bg-white/10 px-6 py-3 text-base font-semibold text-white backdrop-blur hover:bg-white/20">Start free trial</Link>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 pb-20">
        <h2 className="mb-8 text-center text-2xl font-bold">Built for every kind of business</h2>
        <div className="stagger grid grid-cols-2 gap-4 sm:grid-cols-4">
          {CATS.map((c) => (
            <Link key={c.slug} to={`/discover?category=${c.slug}`}
              className="card flex flex-col items-center gap-2 p-6 text-center hover:border-brand-300">
              <span className="text-3xl">{c.icon}</span>
              <span className="text-sm font-medium">{c.name}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto grid max-w-6xl gap-8 px-6 py-16 sm:grid-cols-3">
          {[
            { icon: Store, t: "For business owners", d: "Your own website, dashboard, QR codes, staff accounts and payments." },
            { icon: Users, t: "For staff", d: "Role-based apps: waiters get orders, housekeeping gets rooms, trainers get members." },
            { icon: QrCode, t: "For customers", d: "Scan a QR, browse menus and rooms, order and book — no app needed." },
          ].map((f) => (
            <div key={f.t} className="text-center">
              <f.icon className="mx-auto text-brand-600" size={32} />
              <h3 className="mt-3 font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-slate-500">{f.d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
