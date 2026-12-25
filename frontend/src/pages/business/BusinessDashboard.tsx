import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, assetUrl } from "../../lib/api";
import { StatCard, Badge, statusColor, Spinner } from "../../components/ui";
import { Sparkles, Send, ShoppingCart, CalendarCheck, Package, Users, QrCode, ExternalLink } from "lucide-react";

export default function BusinessDashboard() {
  const [biz, setBiz] = useState<any>(null);
  const [dash, setDash] = useState<any>(null);
  const [ai, setAi] = useState<any>(null);
  const [chat, setChat] = useState("");
  const [chatLog, setChatLog] = useState<{ q: string; a: string }[]>([]);

  useEffect(() => {
    api("/api/business/me").then(setBiz).catch(() => {});
    api("/api/business/dashboard").then(setDash).catch(() => {});
    api("/api/business/ai/insights").then(setAi).catch(() => {});
  }, []);

  const ask = async () => {
    if (!chat.trim()) return;
    const q = chat; setChat("");
    const r = await api("/api/business/ai/chat", { method: "POST", body: JSON.stringify({ message: q }) });
    setChatLog([...chatLog, { q, a: r.reply }]);
  };

  if (!biz) return <Spinner />;

  if (biz.status !== "active") {
    return (
      <div className="mx-auto max-w-lg pt-16">
        <div className="card p-8 text-center">
          <h1 className="text-xl font-bold">{biz.name}</h1>
          <Badge color={statusColor(biz.status)}>{biz.status}</Badge>
          <p className="mt-4 text-sm text-slate-500">
            {biz.status === "pending"
              ? "Your business is awaiting approval by the platform team. You'll be able to manage everything once activated. Your free trial starts on activation."
              : "This business account is not active. Contact support."}
          </p>
        </div>
      </div>
    );
  }

  const sub = biz.subscription;
  return (
    <div>
      {/* Hero banner */}
      <div className="animate-fade-up relative mb-6 overflow-hidden rounded-2xl bg-gradient-to-br from-brand-700 via-indigo-600 to-fuchsia-600 p-6 text-white shadow-lg md:p-8">
        {biz.cover_url && <img src={assetUrl(biz.cover_url)} alt="" className="absolute inset-0 h-full w-full object-cover opacity-25" />}
        <div className="hero-grid absolute inset-0" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              {biz.logo_url
                ? <img src={assetUrl(biz.logo_url)} alt="" className="h-12 w-12 rounded-xl border-2 border-white/40 object-cover" />
                : <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/20 text-2xl backdrop-blur">🏪</span>}
              <div>
                <h1 className="text-2xl font-extrabold md:text-3xl">{biz.name}</h1>
                <p className="text-sm text-indigo-100">{biz.category?.name || ""}{biz.city ? ` · ${biz.city}` : ""}</p>
              </div>
            </div>
            {biz.tagline && <p className="mt-2 text-sm text-indigo-100">{biz.tagline}</p>}
          </div>
          <a href={`/business/${biz.slug}`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2 text-sm font-semibold backdrop-blur transition hover:bg-white/25">
            <ExternalLink size={15} /> View public page
          </a>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard label="Orders" value={dash?.orders_total ?? "—"} icon={<ShoppingCart size={18} />} tone="brand" />
        <StatCard label="Bookings" value={dash?.bookings_total ?? "—"} icon={<CalendarCheck size={18} />} tone="sky" />
        <StatCard label="Catalog items" value={dash?.catalog_items ?? "—"} icon={<Package size={18} />} tone="emerald" />
        <StatCard label="Employees" value={dash?.employees ?? "—"} icon={<Users size={18} />} tone="violet" />
      </div>
      {sub && (
        <div className="card mt-6 flex items-center justify-between p-5">
          <div>
            <p className="font-semibold">Subscription: {sub.plan?.name}</p>
            <p className="text-sm text-slate-500">
              {sub.status === "trialing" && sub.trial_ends_at
                ? `Free trial ends ${new Date(sub.trial_ends_at).toLocaleDateString()}`
                : `Renews ${new Date(sub.current_period_end).toLocaleDateString()}`}
            </p>
          </div>
          <Badge color={statusColor(sub.status)}>{sub.status}</Badge>
        </div>
      )}
      {/* AI Copilot */}
      <div className="card mt-6 border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5">
        <h3 className="flex items-center gap-2 font-semibold"><Sparkles size={18} className="text-brand-600" /> BizPilot — your AI assistant</h3>
        {ai?.insights && <p className="mt-2 whitespace-pre-line text-sm text-slate-600">{ai.insights}</p>}
        <div className="mt-3 space-y-2">
          {chatLog.map((m, i) => (
            <div key={i} className="text-sm">
              <p className="font-medium text-slate-800">You: {m.q}</p>
              <p className="text-slate-600">BizPilot: {m.a}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <input className="input" placeholder="Ask anything — 'what should I add to my menu?', 'how were sales this month?'" value={chat} onChange={(e) => setChat(e.target.value)} onKeyDown={(e) => e.key === "Enter" && ask()} />
          <button className="btn-primary" onClick={ask}><Send size={16} /></button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <Link to="/business/manage" className="btn-primary">⚙️ Manage business</Link>
        <Link to="/business/manage" className="btn-secondary" onClick={() => sessionStorage.setItem("biz_tab", "Tables")}><QrCode size={15} /> Table QRs</Link>
      </div>
      <div className="card mt-6 p-5">
        <h3 className="font-semibold">Public page</h3>
        <p className="mt-1 text-sm text-slate-500">Your customers find you at:</p>
        <a className="mt-1 inline-block text-brand-600 hover:underline" href={`/business/${biz.slug}`} target="_blank" rel="noreferrer">/business/{biz.slug}</a>
      </div>
    </div>
  );
}
