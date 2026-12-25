import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { PageHeader, StatCard, Spinner, Badge, statusColor } from "../../components/ui";
import { Store, CheckCircle2, Clock, Users, Wallet, TrendingUp, CreditCard, ShoppingBag } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

export default function CompanyDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [pending, setPending] = useState<any[]>([]);
  const [report, setReport] = useState<any[]>([]);

  const load = () => {
    api("/api/company/stats").then(setStats);
    api("/api/company/businesses?status=pending").then(setPending);
    api("/api/company/reports/revenue?days=30").then((r) => setReport(r.series));
  };
  useEffect(load, []);

  const setStatus = async (id: string, status: string) => {
    await api(`/api/company/businesses/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, is_verified: status === "active" }) });
    load();
  };

  if (!stats) return <Spinner />;

  const cards: [string, any, any, string][] = [
    ["Total businesses", stats.total_businesses, <Store size={18} />, "brand"],
    ["Active", stats.active_businesses, <CheckCircle2 size={18} />, "emerald"],
    ["Pending approval", stats.pending_businesses, <Clock size={18} />, "amber"],
    ["Customers", stats.total_customers, <Users size={18} />, "sky"],
    ["Platform revenue", `₹${Number(stats.total_revenue).toLocaleString("en-IN")}`, <Wallet size={18} />, "violet"],
    ["Revenue (30d)", `₹${Number(stats.revenue_this_month).toLocaleString("en-IN")}`, <TrendingUp size={18} />, "rose"],
    ["Active subscriptions", stats.active_subscriptions, <CreditCard size={18} />, "emerald"],
    ["Orders / Bookings", `${stats.total_orders} / ${stats.total_bookings}`, <ShoppingBag size={18} />, "brand"],
  ];

  return (
    <div>
      <PageHeader title="Super Admin Dashboard" subtitle="Platform overview & approvals" />
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map(([l, v, icon, tone]) => <StatCard key={l} label={l} value={v} icon={icon} tone={tone} />)}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-4 font-semibold">Revenue — last 30 days</h3>
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={report}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area type="monotone" dataKey="amount" stroke="#4f46e5" fill="#c7d2fe" name="Revenue (₹)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div>
          <h3 className="mb-3 font-semibold">Pending business approvals</h3>
          {pending.length === 0 && <p className="card p-5 text-sm text-slate-500">No pending businesses.</p>}
          <div className="space-y-3">
            {pending.map((b) => (
              <div key={b.id} className="card flex items-center justify-between p-4">
                <div>
                  <p className="font-medium">{b.name}</p>
                  <p className="text-xs text-slate-500">{b.category} · {b.city || "—"} · {b.owner_email}</p>
                </div>
                <div className="flex gap-2">
                  <button className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => setStatus(b.id, "active")}>Approve</button>
                  <button className="btn-danger !px-3 !py-1.5 text-xs" onClick={() => setStatus(b.id, "rejected")}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
