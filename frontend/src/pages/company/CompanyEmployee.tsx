import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { PageHeader, StatCard, Table, Badge, Spinner, statusColor } from "../../components/ui";

// Company employees see only the modules the super admin assigned.
// "dept:mod1,mod2" — plain department names map to a default set server-side;
// here we render module cards gated by the assigned list.
const MODULE_VIEWS: Record<string, { title: string; path: string }> = {
  businesses: { title: "Businesses", path: "/api/company/businesses" },
  payments: { title: "Payments", path: "/api/company/payments" },
  reports: { title: "Reports", path: "/api/company/stats" },
};

function allowedModules(role: string): Set<string> {
  if (role.includes(":")) return new Set(role.split(":", 1)[1].split(",").map((s) => s.trim()).filter(Boolean));
  // department defaults
  const dept: Record<string, string[]> = {
    sales: ["businesses", "reports"], support: ["businesses", "payments"],
    finance: ["payments", "reports"], marketing: ["businesses", "reports"],
    operations: ["businesses", "payments", "reports"],
  };
  return new Set(dept[role] || []);
}

export default function CompanyEmployee() {
  const { user } = useAuth();
  const mods = allowedModules(user?.role || "");
  const [view, setView] = useState<string>([...mods][0] || "");
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!view) return;
    const conf = MODULE_VIEWS[view];
    if (conf) api(conf.path).then(setData).catch(() => setData(null));
  }, [view]);

  if (!user) return <Spinner />;
  if (mods.size === 0) {
    return <div className="card m-8 p-8 text-center"><p className="text-slate-500">No modules assigned. Contact your administrator.</p></div>;
  }

  return (
    <div className="p-2">
      <PageHeader title={`Welcome, ${user.full_name}`} subtitle={`Department: ${user.role.split(":")[0]} · Modules: ${[...mods].join(", ")}`} />
      <div className="mb-5 flex gap-2">
        {[...mods].filter((m) => MODULE_VIEWS[m]).map((m) => (
          <button key={m} onClick={() => setView(m)} className={`rounded-lg px-4 py-2 text-sm ${view === m ? "bg-brand-600 text-white" : "bg-white border"}`}>{MODULE_VIEWS[m].title}</button>
        ))}
      </div>
      {view === "businesses" && data && <BusinessesView rows={data} />}
      {view === "payments" && data && <PaymentsView rows={data} />}
      {view === "reports" && data && <ReportsView stats={data} />}
    </div>
  );
}

function BusinessesView({ rows }: { rows: any[] }) {
  return <Table head={["Business", "Category", "Status", "Joined"]}>
    {rows.map((b: any) => <tr key={b.id}><td className="td font-medium">{b.name}</td><td className="td">{b.category}</td>
      <td className="td"><Badge color={statusColor(b.status)}>{b.status}</Badge></td><td className="td">{new Date(b.created_at).toLocaleDateString()}</td></tr>)}
  </Table>;
}
function PaymentsView({ rows }: { rows: any[] }) {
  return <Table head={["Date", "Kind", "Amount", "Status"]}>
    {rows.map((p: any) => <tr key={p.id}><td className="td">{new Date(p.created_at).toLocaleDateString()}</td><td className="td">{p.kind}</td>
      <td className="td">₹{p.amount}</td><td className="td"><Badge color={statusColor(p.status)}>{p.status}</Badge></td></tr>)}
  </Table>;
}
function ReportsView({ stats }: { stats: any }) {
  return <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
    {[["Businesses", stats.total_businesses], ["Revenue", `₹${stats.total_revenue}`],
      ["Orders", stats.total_orders], ["Subscriptions", stats.active_subscriptions]]
      .map(([l, v]) => <StatCard key={l as string} label={l as string} value={v} />)}
  </div>;
}
