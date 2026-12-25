import { FormEvent, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, assetUrl } from "../../lib/api";
import { Field, Spinner, Badge } from "../../components/ui";
import { Search, MapPin, Star, Navigation } from "lucide-react";
import { themeFor } from "../../lib/themes";
import ThemeToggle from "../../components/ThemeToggle";
import MobileTabBar from "../../components/MobileTabBar";
import { getSavedGeo, requestGeo } from "../../lib/geo";

export default function Discover() {
  const [params, setParams] = useSearchParams();
  const [categories, setCategories] = useState<any[]>([]);
  const [biz, setBiz] = useState<any[]>([]);
  const [q, setQ] = useState(params.get("q") || "");
  const [category, setCategory] = useState(params.get("category") || "");
  const [city, setCity] = useState("");
  const [loading, setLoading] = useState(true);
  const [nearMe, setNearMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => { api("/api/people/categories").then(setCategories).catch(() => {}); }, []);

  const load = () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set("q", q); if (category) qs.set("category", category); if (city) qs.set("city", city);
    if (nearMe) { qs.set("lat", String(nearMe.lat)); qs.set("lng", String(nearMe.lng)); qs.set("radius_km", "25"); }
    api(`/api/people/businesses?${qs}`).then(setBiz).finally(() => setLoading(false));
  };
  useEffect(load, [category, nearMe]);

  // Auto-apply saved location (captured at login or a previous "Near me").
  useEffect(() => {
    const g = getSavedGeo();
    if (g) setNearMe({ lat: g.lat, lng: g.lng });
  }, []);

  const goNearMe = () => {
    setLocating(true);
    requestGeo().then((g) => {
      if (g) setNearMe({ lat: g.lat, lng: g.lng });
      setLocating(false);
    });
  };

  const submit = (e: FormEvent) => { e.preventDefault(); load(); };

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link to="/" className="text-xl font-bold text-brand-700">BizPlatform</Link>
          <nav className="flex items-center gap-3 text-sm">
            <Link to="/account" className="text-slate-600 hover:text-brand-700 dark:text-slate-300">My account</Link>
            <ThemeToggle />
            <Link to="/login/customer" className="btn-primary !py-1.5">Sign in</Link>
          </nav>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-8">
        <form onSubmit={submit} className="card flex flex-col gap-3 p-4 sm:flex-row">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3 top-3 text-slate-400" />
            <input className="input !pl-9" placeholder="Search businesses, cities…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <input className="input sm:w-48" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} />
          <button type="button" onClick={goNearMe} className={`btn-secondary whitespace-nowrap ${nearMe ? "!bg-brand-600 !text-white" : ""}`}>
            <Navigation size={15} /> {locating ? "Locating…" : nearMe ? "Near me ✓" : "Near me"}
          </button>
          <button className="btn-primary">Search</button>
        </form>

        <div className="mt-6 flex flex-wrap gap-2">
          <button onClick={() => setCategory("")} className={`rounded-full px-4 py-1.5 text-sm ${!category ? "bg-brand-600 text-white" : "bg-white border"}`}>All</button>
          {categories.map((c) => (
            <button key={c.id} onClick={() => setCategory(c.slug)}
              className={`rounded-full px-4 py-1.5 text-sm ${category === c.slug ? "bg-brand-600 text-white" : "bg-white border"}`}>
              {c.name} <span className="opacity-60">({c.business_count})</span>
            </button>
          ))}
        </div>

        {loading ? <Spinner /> : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {biz.map((b) => (
              <Link key={b.id} to={`/business/${b.slug}`} className="card overflow-hidden hover:shadow-md transition">
                <div className="relative h-36 bg-slate-200">
                  {b.cover_url
                    ? <img src={assetUrl(b.cover_url)} alt={b.name} className="h-full w-full object-cover" loading="lazy" />
                    : <div className={`flex h-full items-center justify-center bg-gradient-to-br ${themeFor(b.category?.slug).gradient}`}><span className="text-5xl">{themeFor(b.category?.slug).emoji}</span></div>}
                  <div className="absolute bottom-2 left-2 flex gap-1">
                    {b.rating_avg && <span className="flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium"><Star size={12} className="fill-amber-400 text-amber-400" />{b.rating_avg}</span>}
                  </div>
                </div>
                <div className="p-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold">{b.name} {b.is_verified && <Badge color="blue">✓</Badge>}</h3>
                  </div>
                  <p className="text-xs text-brand-600">{b.category?.name}</p>
                  <p className="mt-1 flex items-center gap-1 text-sm text-slate-500"><MapPin size={14} />{b.distance_km != null ? `${b.distance_km} km away · ` : ""}{b.city || b.address || "—"}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-slate-500">{b.tagline}</p>
                </div>
              </Link>
            ))}
            {biz.length === 0 && <p className="col-span-full py-12 text-center text-slate-500">No businesses found. Try different filters.</p>}
          </div>
        )}
      </div>
      <MobileTabBar />
    </div>
  );
}
