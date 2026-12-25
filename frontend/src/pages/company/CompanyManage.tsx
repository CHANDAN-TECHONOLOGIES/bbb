import { FormEvent, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { api } from "../../lib/api";
import { PageHeader, Table, Field, Badge, statusColor, Spinner } from "../../components/ui";

const TABS = ["Businesses", "Categories", "Plans", "Employees", "Payments", "Reports", "Demo data"];

export default function CompanyManage() {
  const [tab, setTab] = useState("Businesses");
  return (
    <div>
      <PageHeader title="Platform Management" />
      <div className="mb-5 flex gap-2 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium ${tab === t ? "border-b-2 border-brand-600 text-brand-700" : "text-slate-500 hover:text-slate-800"}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Businesses" && <BusinessesTab />}
      {tab === "Categories" && <CategoriesTab />}
      {tab === "Plans" && <PlansTab />}
      {tab === "Employees" && <EmployeesTab />}
      {tab === "Payments" && <PaymentsTab />}
      {tab === "Reports" && <ReportsTab />}
      {tab === "Demo data" && <DemoDataTab />}
    </div>
  );
}

function BusinessesTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = () => api(`/api/company/businesses${filter ? `?status_filter=${filter}` : ""}`).then(setRows);
  useEffect(() => { load(); }, [filter]);
  useEffect(() => { setSelected([]); setNotice(""); }, [filter]);
  const setStatus = async (id: string, status: string) => {
    await api(`/api/company/businesses/${id}/status`, { method: "PATCH", body: JSON.stringify({ status, is_verified: status === "active" }) });
    load();
  };
  const toggle = (id: string) => setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const allSelected = rows.length > 0 && rows.every((b) => selected.includes(b.id));
  const toggleAll = () => setSelected(allSelected ? [] : rows.map((b) => b.id));
  const deleteBusinesses = async (ids: string[]) => {
    if (!ids.length || busy) return;
    const targets = rows.filter((b) => ids.includes(b.id));
    const members = targets.reduce((s, b) => s + (b.member_count || 0), 0);
    const orders = targets.reduce((s, b) => s + (b.order_count || 0), 0);
    const bookings = targets.reduce((s, b) => s + (b.booking_count || 0), 0);
    const typed = window.prompt(
      `Permanently delete ${ids.length} business(es)? This removes their catalog, orders, bookings, payments, QR codes and staff access.\n\nMembers affected: ${members} · Orders: ${orders} · Bookings: ${bookings}\n\nType DELETE to confirm:`
    );
    if (typed !== "DELETE") return;
    setBusy(true); setNotice("");
    try {
      const res = await api("/api/company/businesses/delete", {
        method: "POST", body: JSON.stringify({ ids, confirm: "DELETE" }),
      });
      const skipped = res.skipped?.length ? ` · ${res.skipped.length} skipped` : "";
      setNotice(`Deleted ${res.deleted_count} business(es)${skipped}.`);
      setSelected([]);
      load();
    } catch (e: any) {
      setNotice(e.message || "Delete failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {["", "pending", "active", "suspended", "rejected"].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className={`rounded-full px-3 py-1 text-xs ${filter === s ? "bg-brand-600 text-white" : "bg-slate-100"}`}>{s || "all"}</button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {selected.length > 0 && <span className="text-xs text-slate-500">{selected.length} selected</span>}
          <button className="btn-danger !px-3 !py-1.5 text-xs" disabled={!selected.length || busy} onClick={() => deleteBusinesses(selected)}>
            <Trash2 size={13} className="mr-1 inline" />Delete selected
          </button>
        </div>
      </div>
      {notice && <p className="mb-3 rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">{notice}</p>}
      <Table head={["", "Business", "Category", "Owner", "City", "Status", "Joined", "Actions"]}>
        {rows.map((b) => (
          <tr key={b.id}>
            <td className="td w-8">
              <input type="checkbox" checked={selected.includes(b.id)} onChange={() => toggle(b.id)} aria-label={`Select ${b.name}`} />
            </td>
            <td className="td font-medium">{b.name}<br /><span className="text-xs text-slate-400">/{b.slug}</span>
              <span className="mt-1 block text-[11px] text-slate-400">{b.member_count || 0} members · {b.order_count || 0} orders · {b.booking_count || 0} bookings</span>
            </td>
            <td className="td">{b.category}</td><td className="td">{b.owner_email}</td>
            <td className="td">{b.city || "—"}</td>
            <td className="td"><Badge color={statusColor(b.status)}>{b.status}</Badge>{b.is_verified && <Badge color="blue">verified</Badge>}</td>
            <td className="td">{new Date(b.created_at).toLocaleDateString()}</td>
            <td className="td">
              <div className="flex gap-1">
                {b.status !== "active" && <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => setStatus(b.id, "active")}>Activate</button>}
                {b.status === "active" && <button className="btn-secondary !px-2 !py-1 text-xs" onClick={() => setStatus(b.id, "suspended")}>Suspend</button>}
                {b.status === "suspended" && <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => setStatus(b.id, "active")}>Restore</button>}
                <button className="btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => deleteBusinesses([b.id])}>Delete</button>
              </div>
            </td>
          </tr>
        ))}
      </Table>
      {rows.length > 0 && (
        <label className="mt-3 flex items-center gap-2 text-xs text-slate-500">
          <input type="checkbox" checked={allSelected} onChange={toggleAll} /> Select all visible
        </label>
      )}
    </div>
  );
}

function CategoriesTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ name: "", slug: "", description: "", icon: "" });
  const load = () => api("/api/company/categories").then(setRows);
  useEffect(() => { void load(); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/company/categories", { method: "POST", body: JSON.stringify({ ...form, is_active: true }) });
    setForm({ name: "", slug: "", description: "", icon: "" }); load();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">New category</h3>
        <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Slug"><input className="input" required value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} /></Field>
        <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <Field label="Icon"><input className="input" value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} /></Field>
        <button className="btn-primary w-full">Add category</button>
      </form>
      <div className="lg:col-span-2">
        <Table head={["Name", "Slug", "Description", "Active"]}>
          {rows.map((c) => <tr key={c.id}><td className="td font-medium">{c.name}</td><td className="td">{c.slug}</td><td className="td">{c.description}</td><td className="td"><Badge color={c.is_active ? "green" : "red"}>{c.is_active ? "yes" : "no"}</Badge></td></tr>)}
        </Table>
      </div>
    </div>
  );
}

function PlansTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ name: "", slug: "", monthly_price: 0, annual_price: 0, trial_days: 30, max_employees: 5, description: "" });
  const load = () => api("/api/company/plans").then(setRows);
  useEffect(() => { void load(); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/company/plans", { method: "POST", body: JSON.stringify({ ...form, currency: "INR", is_active: true }) });
    setForm({ name: "", slug: "", monthly_price: 0, annual_price: 0, trial_days: 30, max_employees: 5, description: "" }); load();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">New plan</h3>
        {[["Name", "name"], ["Slug", "slug"], ["Monthly price (₹)", "monthly_price"], ["Annual price (₹)", "annual_price"], ["Trial days", "trial_days"], ["Max employees", "max_employees"]].map(([l, k]) => (
          <Field key={k} label={l}><input className="input" type={k.includes("price") || k.includes("days") || k.includes("employees") ? "number" : "text"} required value={(form as any)[k]} onChange={(e) => setForm({ ...form, [k]: isNaN(Number(e.target.value)) || e.target.value === "" ? e.target.value : Number(e.target.value) })} /></Field>
        ))}
        <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <button className="btn-primary w-full">Add plan</button>
      </form>
      <div className="lg:col-span-2">
        <Table head={["Plan", "Monthly", "Annual", "Trial", "Max emp", "Status"]}>
          {rows.map((p) => <tr key={p.id}><td className="td font-medium">{p.name}</td><td className="td">₹{p.monthly_price}</td><td className="td">₹{p.annual_price}</td><td className="td">{p.trial_days}d</td><td className="td">{p.max_employees}</td><td className="td"><Badge color={p.is_active ? "green" : "red"}>{p.is_active ? "active" : "off"}</Badge></td></tr>)}
        </Table>
      </div>
    </div>
  );
}

const DEPTS = ["sales", "support", "finance", "marketing", "operations"];

function EmployeesTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [modules, setModules] = useState<string[]>([]);
  const [form, setForm] = useState({ email: "", password: "", full_name: "", phone: "", department: "support", modules: "" });
  const load = () => api("/api/company/employees").then(setRows);
  useEffect(() => {
    load();
    api("/api/company/modules").then((r: any) => setModules(r.modules));
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/company/employees", { method: "POST", body: JSON.stringify(form) });
    setForm({ email: "", password: "", full_name: "", phone: "", department: "support", modules: "" }); load();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">New company employee</h3>
        <Field label="Full name"><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Mobile number"><input className="input" type="tel" inputMode="tel" autoComplete="tel" required minLength={8} maxLength={20} placeholder="+91 98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Password"><input className="input" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Department">
          <select className="input" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
            {DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </Field>
        <Field label="Modules (comma-separated, blank = all dept modules)">
          <input className="input" placeholder={modules.slice(0, 4).join(", ")} value={form.modules} onChange={(e) => setForm({ ...form, modules: e.target.value })} />
        </Field>
        <button className="btn-primary w-full">Add employee</button>
      </form>
      <div className="lg:col-span-2">
        <Table head={["Name", "Email", "Department / modules", "Status", "Actions"]}>
          {rows.map((u) => (
            <tr key={u.id}>
              <td className="td font-medium">{u.full_name}</td><td className="td">{u.email}</td>
              <td className="td text-xs">{u.role}</td>
              <td className="td"><Badge color={statusColor(u.status)}>{u.status}</Badge></td>
              <td className="td">
                <button className="btn-danger !px-2 !py-1 text-xs" onClick={async () => { await api(`/api/company/employees/${u.id}`, { method: "DELETE" }); load(); }}>Remove</button>
              </td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

function PaymentsTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [subs, setSubs] = useState<any[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const load = () => {
    api("/api/company/payments").then(setRows);
    api("/api/company/subscription-payments").then(setSubs).catch(() => setSubs([]));
  };
  useEffect(() => { load(); }, []);
  const act = async (id: string, action: "confirm" | "reject") => {
    if (busy) return;
    setBusy(id); setNotice("");
    try {
      await api(`/api/company/subscription-payments/${id}/${action}`, { method: "POST" });
      load();
    } catch (e: any) {
      setNotice(e.message || "Action failed");
    } finally { setBusy(null); }
  };
  const total = rows.filter((r) => r.status === "paid").reduce((s, r) => s + r.amount, 0);
  const pendingSubs = subs.filter((s) => s.status !== "paid" && s.status !== "failed");
  return (
    <div className="space-y-6">
      {pendingSubs.length > 0 && (
        <div className="card border-amber-200 p-5">
          <h3 className="font-semibold">Subscription payments to confirm ({pendingSubs.length})</h3>
          <p className="mt-1 text-xs text-slate-500">Direct-UPI subscription payments appear here after the business marks them paid. Confirm only after the money is in your UPI account.</p>
          {notice && <p className="mt-2 rounded-lg bg-red-50 p-2 text-sm text-red-600">{notice}</p>}
          <Table head={["Date", "Business", "Payer", "Plan", "Amount", "Method", "Status", "Actions"]}>
            {pendingSubs.map((s) => (
              <tr key={s.id}>
                <td className="td">{new Date(s.created_at).toLocaleDateString()}</td>
                <td className="td font-medium">{s.business_name || "—"}</td>
                <td className="td">{s.payer_name || s.payer_email || "—"}</td>
                <td className="td text-xs">{s.description}</td>
                <td className="td">₹{s.amount}</td>
                <td className="td"><Badge color={s.method === "upi" ? "green" : "blue"}>{s.method}</Badge></td>
                <td className="td"><Badge color={statusColor(s.status)}>{s.status}</Badge></td>
                <td className="td">
                  <div className="flex gap-1">
                    <button className="btn-primary !px-2 !py-1 text-xs" disabled={busy === s.id} onClick={() => act(s.id, "confirm")}>Confirm</button>
                    <button className="btn-danger !px-2 !py-1 text-xs" disabled={busy === s.id} onClick={() => act(s.id, "reject")}>Reject</button>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}
      <div>
        <p className="mb-4 text-sm text-slate-600">Collected: <b>₹{total.toLocaleString("en-IN")}</b> across {rows.length} payments</p>
        <Table head={["Date", "Kind", "Amount", "Status", "Description", "Business"]}>
          {rows.map((p) => (
            <tr key={p.id}><td className="td">{new Date(p.created_at).toLocaleDateString()}</td><td className="td">{p.kind}</td>
              <td className="td">₹{p.amount}</td><td className="td"><Badge color={statusColor(p.status)}>{p.status}</Badge></td>
              <td className="td">{p.description}</td><td className="td font-mono text-xs">{p.business_id?.slice(0, 8)}</td></tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

function ReportsTab() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api("/api/company/stats").then(setData); }, []);
  if (!data) return <Spinner />;
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
      {[["Businesses", data.total_businesses], ["Customers", data.total_customers],
        ["Employees", data.total_employees], ["Reviews", data.total_reviews],
        ["Orders", data.total_orders], ["Bookings", data.total_bookings],
        ["Subscriptions", data.active_subscriptions], ["Revenue", `₹${Number(data.total_revenue).toLocaleString("en-IN")}`]]
        .map(([l, v]) => <div key={l as string} className="card p-4"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold">{v}</p></div>)}
    </div>
  );
}

function DemoDataTab() {
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const load = () => api("/api/company/demo-data").then(setData);
  useEffect(() => { void load(); }, []);
  const purge = async () => {
    if (!data || busy) return;
    const c = data.counts || {};
    const typed = window.prompt(
      `Permanently delete ALL demo/seeded data?\n\nBusinesses: ${data.businesses?.length || 0} · Accounts: ${data.users?.length || 0}\nOrders: ${c.orders || 0} · Bookings: ${c.bookings || 0} · Reviews: ${c.reviews || 0} · Payments: ${c.payments || 0}\n\nThis cannot be undone. Type DELETE to confirm:`
    );
    if (typed !== "DELETE") return;
    setBusy(true); setNotice("");
    try {
      const res = await api("/api/company/demo-data/delete", { method: "POST", body: JSON.stringify({ confirm: "DELETE" }) });
      setNotice(`Deleted ${res.deleted_businesses} demo business(es) and ${res.deleted_users} demo account(s).`);
      setData(null);
      load();
    } catch (e: any) {
      setNotice(e.message || "Demo data delete failed");
    } finally {
      setBusy(false);
    }
  };
  if (!data) return <Spinner />;
  const empty = !(data.businesses?.length || data.users?.length);
  return (
    <div className="space-y-5">
      <div className="card max-w-3xl border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/30">
        <h3 className="font-semibold text-amber-900 dark:text-amber-200">Demo / seeded data</h3>
        <p className="mt-1 text-sm text-amber-800 dark:text-amber-300">
          Removes every business and account flagged as demo data, including their catalog, orders, bookings, reviews, payments, QR codes and sessions. Real businesses and accounts are not touched.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-xs">
          {["orders", "bookings", "reviews", "favorites", "notifications", "payments", "catalog_items", "dine_tables", "qr_codes"].map((k) => (
            <span key={k} className="rounded-full bg-white px-3 py-1 dark:bg-slate-800">{k.replace(/_/g, " ")}: <b>{data.counts?.[k] || 0}</b></span>
          ))}
        </div>
        <button className="btn-danger mt-4" disabled={busy || empty} onClick={purge}>
          <Trash2 size={15} className="mr-1 inline" />{busy ? "Deleting…" : "Delete all demo data"}
        </button>
        {empty && <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">No demo data found.</p>}
      </div>
      {notice && <p className="rounded-lg bg-slate-100 p-3 text-sm dark:bg-slate-800">{notice}</p>}
      {!!data.businesses?.length && (
        <div>
          <h4 className="mb-2 font-semibold">Demo businesses ({data.businesses.length})</h4>
          <Table head={["Name", "Slug", "Status"]}>
            {data.businesses.map((b: any) => <tr key={b.id}><td className="td font-medium">{b.name}</td><td className="td">/{b.slug}</td><td className="td"><Badge color={statusColor(b.status)}>{b.status}</Badge></td></tr>)}
          </Table>
        </div>
      )}
      {!!data.users?.length && (
        <div>
          <h4 className="mb-2 font-semibold">Demo accounts ({data.users.length})</h4>
          <Table head={["Name", "Email", "Type", "Status"]}>
            {data.users.map((u: any) => <tr key={u.id}><td className="td font-medium">{u.full_name}</td><td className="td">{u.email}</td><td className="td">{u.user_type.replace(/_/g, " ")}</td><td className="td"><Badge color={statusColor(u.status)}>{u.status}</Badge></td></tr>)}
          </Table>
        </div>
      )}
    </div>
  );
}
