import { FormEvent, useEffect, useState } from "react";
import { api, assetUrl, auth, qrImg, uploadFile } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { PageHeader, Table, Field, Badge, statusColor, Spinner } from "../../components/ui";
import MapPicker from "../../components/MapPicker";

const TABS = ["Profile", "Catalog", "Tables", "Orders", "Bookings", "Employees", "QR Codes", "Reviews", "Analytics", "Subscription"];

export default function BusinessManage() {
  const [tab, setTab] = useState(() => sessionStorage.getItem("biz_tab") || "Profile");
  useEffect(() => { sessionStorage.removeItem("biz_tab"); }, []);
  return (
    <div>
      <PageHeader title="Manage Business" />
      <div className="mb-5 flex flex-wrap gap-2 border-b border-slate-200">
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-4 py-2 text-sm font-medium ${tab === t ? "border-b-2 border-brand-600 text-brand-700" : "text-slate-500 hover:text-slate-800"}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === "Profile" && <><ProfileTab /><OwnerAccountCard /></>}
      {tab === "Catalog" && <CatalogTab />}
      {tab === "Tables" && <TablesTab />}
      {tab === "Orders" && <OrdersTab />}
      {tab === "Bookings" && <BookingsTab />}
      {tab === "Employees" && <EmployeesTab />}
      {tab === "QR Codes" && <QrTab />}
      {tab === "Reviews" && <ReviewsTab />}
      {tab === "Analytics" && <AnalyticsTab />}
      {tab === "Subscription" && <SubscriptionTab />}
    </div>
  );
}

function ProfileTab() {
  const [biz, setBiz] = useState<any>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => { api("/api/business/me").then(setBiz); }, []);
  if (!biz) return <Spinner />;
  const set = (k: string) => (e: any) => setBiz({ ...biz, [k]: e.target.value });
  const save = async (e: FormEvent) => {
    e.preventDefault();
    const { subscription, category, ...payload } = biz;
    await api("/api/business/me", { method: "PUT", body: JSON.stringify(payload) });
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  };
  return (
    <form onSubmit={save} className="card max-w-2xl space-y-4 p-6">
      <h3 className="font-semibold">Business profile & website</h3>
      {[["Business name", "name"], ["Tagline", "tagline"], ["Phone", "phone"], ["Email", "email"],
        ["Address", "address"], ["City", "city"], ["State", "state"], ["Country", "country"],
        ["UPI ID (direct customer payments)", "upi_vpa"], ["UPI payee name", "upi_payee_name"],
        ["Website theme", "website_theme"]].map(([l, k]) => (
        <Field key={k} label={l}><input className="input" value={biz[k] || ""} onChange={set(k)} /></Field>
      ))}
      <div className="grid gap-4 sm:grid-cols-2">
        {[["Logo", "logo_url"], ["Cover image", "cover_url"]].map(([label, key]) => (
          <div key={key} className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
            <p className="mb-2 text-sm font-medium dark:text-slate-200">{label}</p>
            {biz[key] && <img src={assetUrl(biz[key])} alt={label} className="mb-2 h-20 w-full rounded-lg object-cover" />}
            <label className="btn-secondary cursor-pointer !px-3 !py-1.5 text-xs">
              {biz[key] ? "Replace" : "Upload"}
              <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return;
                try { const url = await uploadFile(f); setBiz({ ...biz, [key]: url }); }
                catch (err: any) { alert(err.message); }
              }} />
            </label>
            <p className="mt-1 truncate text-[10px] text-slate-400">{biz[key] || "No image"}</p>
          </div>
        ))}
      </div>
      <Field label="Description"><textarea className="input" rows={3} value={biz.description || ""} onChange={set("description")} /></Field>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">Business location (map)</p>
        <MapPicker
          lat={biz.latitude} lng={biz.longitude}
          onChange={(la, ln) => setBiz({ ...biz, latitude: la, longitude: ln })}
          onGeocode={(label, la, ln, extra) => setBiz({
            ...biz, latitude: la, longitude: ln,
            address: biz.address || label,
            city: extra?.city || biz.city, state: extra?.state || biz.state,
          })}
        />
      </div>
      <Field label={'Opening hours (JSON, e.g. {"mon":"9-21"})'}><input className="input" value={biz.opening_hours || ""} onChange={set("opening_hours")} /></Field>
      {saved && <p className="text-sm text-emerald-600">Saved.</p>}
      <button className="btn-primary">Save profile</button>
    </form>
  );
}

function OwnerAccountCard() {
  const { user, refresh } = useAuth();
  const [name, setName] = useState(user?.full_name || "");
  const [phone, setPhone] = useState(user?.phone || "");
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return null;

  const saveProfile = async () => {
    setBusy(true); setMsg(""); setErr("");
    try { await auth.updateMe({ full_name: name, phone }); setMsg("Account updated."); refresh(); }
    catch (e: any) { setErr(e.message || "Update failed"); }
    setBusy(false);
  };
  const savePassword = async () => {
    setBusy(true); setMsg(""); setErr("");
    try { await auth.changePassword(cur, next); setMsg("Password changed."); setCur(""); setNext(""); }
    catch (e: any) { setErr(e.message || "Could not change password"); }
    setBusy(false);
  };

  return (
    <div className="card mt-6 max-w-2xl p-6">
      <h3 className="mb-1 font-semibold">Your account</h3>
      <p className="mb-4 text-xs text-slate-500">{user.email} · {user.user_type.replace(/_/g, " ")}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Mobile number"><input className="input" type="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <button className="btn-secondary" disabled={busy} onClick={saveProfile}>Save account</button>
        </div>
        <div className="space-y-3">
          <Field label="Current password"><input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password (min 8 chars)"><input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <button className="btn-secondary" disabled={busy || !cur || next.length < 8} onClick={savePassword}>Change password</button>
        </div>
      </div>
      {msg && <p className="mt-3 text-sm text-emerald-600">{msg}</p>}
      {err && <p className="mt-3 text-sm text-red-600">{err}</p>}
    </div>
  );
}

function TablesTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [bizSlug, setBizSlug] = useState("");
  const [form, setForm] = useState({ label: "", seats: 4, section: "" });
  const load = () => api("/api/business/tables").then(setRows);
  useEffect(() => {
    void load();
    api("/api/business/me").then((b: any) => setBizSlug(b.slug)).catch(() => {});
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/business/tables", { method: "POST", body: JSON.stringify({ ...form, section: form.section || null }) });
    setForm({ label: "", seats: 4, section: "" }); load();
  };
  const qrUrl = (code: string) => qrImg(code);
  return (
    <div>
      <p className="mb-4 text-sm text-slate-500">Print each QR and place it on the table. Guests scan → see today's menu → order & pay → kitchen gets the table number.</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <form onSubmit={submit} className="card h-fit space-y-3 p-5">
          <h3 className="font-semibold">Add table / seat</h3>
          <Field label="Label"><input className="input" required placeholder="Table 1, Seat A2…" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
          <Field label="Seats"><input className="input" type="number" min={1} value={form.seats} onChange={(e) => setForm({ ...form, seats: Number(e.target.value) })} /></Field>
          <Field label="Section (optional)"><input className="input" placeholder="Patio, AC, Pool…" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} /></Field>
          <button className="btn-primary w-full">Create + generate QR</button>
        </form>
        <div className="grid grid-cols-2 gap-4 lg:col-span-2">
          {rows.map((t) => (
            <div key={t.id} className="card flex items-center gap-4 p-4">
              {t.qr_code && <img src={qrUrl(t.qr_code)} alt="QR" className="h-20 w-20" />}
              <div className="flex-1">
                <p className="font-medium">{t.label} <span className="text-xs text-slate-400">{t.seats} seats{t.section ? ` · ${t.section}` : ""}</span></p>
                <Badge color={t.status === "free" ? "green" : "amber"}>{t.status === "free" ? "free" : `busy: ${t.open_order}`}</Badge>
                <button className="btn-danger ml-2 mt-1 !px-2 !py-1 text-xs" onClick={async () => { await api(`/api/business/tables/${t.id}`, { method: "DELETE" }); load(); }}>Remove</button>
              </div>
            </div>
          ))}
          {rows.length === 0 && <p className="text-sm text-slate-500">No tables yet — add your first table to get its QR code.</p>}
        </div>
      </div>
    </div>
  );
}

function biz2category(kind: string) {
  return ({ product: "store", service: "services", menu_item: "menu", room: "rooms", membership: "memberships", course: "courses" } as any)[kind] || kind.replace("_", " ");
}

const KINDS = ["product", "service", "menu_item", "room", "membership", "course"];

function CatalogTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ kind: "product", name: "", description: "", price: 0, stock: "", category_tag: "", prep_time_minutes: "", image_url: "" });
  const [uploading, setUploading] = useState(false);
  const [kind, setKind] = useState("");
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const load = () => api(`/api/business/catalog${kind ? `?kind=${kind}` : ""}`).then(setRows);
  useEffect(() => { void load(); }, [kind]);
  const suggest = async () => {
    setAiBusy(true);
    try {
      const r = await api("/api/business/ai/suggest-items", { method: "POST", body: JSON.stringify({ kind: kind || "product" }) });
      setSuggestions(r.suggestions || []);
    } finally { setAiBusy(false); }
  };
  const addSuggestion = async (s: any) => {
    await api("/api/business/catalog", { method: "POST", body: JSON.stringify({ kind: kind || "product", name: s.name, price: s.price || 0, description: s.description || "" }) });
    setSuggestions(suggestions.filter((x) => x !== s)); load();
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/business/catalog", { method: "POST", body: JSON.stringify({
      ...form, stock: form.stock === "" ? null : Number(form.stock),
      prep_time_minutes: form.prep_time_minutes === "" ? null : Number(form.prep_time_minutes),
    }) });
    setForm({ kind: "product", name: "", description: "", price: 0, stock: "", category_tag: "", prep_time_minutes: "", image_url: "" }); load();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">Add item</h3>
        <Field label="Type">
          <select className="input" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
            {KINDS.map((k) => <option key={k} value={k}>{k.replace("_", " ")}</option>)}
          </select>
        </Field>
        <Field label="Name"><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
        <Field label="Price (₹)"><input className="input" type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} /></Field>
        <Field label="Stock (blank = unlimited)"><input className="input" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} /></Field>
        <Field label="Category tag"><input className="input" value={form.category_tag} onChange={(e) => setForm({ ...form, category_tag: e.target.value })} /></Field>
        <Field label="Prep time (minutes, for ETA estimate)"><input className="input" type="number" min={0} value={form.prep_time_minutes} onChange={(e) => setForm({ ...form, prep_time_minutes: e.target.value })} /></Field>
        <Field label="Description"><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        <div>
          <p className="mb-1 text-sm font-medium text-slate-700 dark:text-slate-200">Item photo</p>
          {form.image_url && <img src={assetUrl(form.image_url)} className="mb-2 h-24 w-full rounded-lg object-cover" alt="" />}
          <label className="btn-secondary cursor-pointer !px-3 !py-1.5 text-xs">
            {uploading ? "Uploading…" : form.image_url ? "Replace photo" : "Upload photo"}
            <input type="file" accept="image/*" className="hidden" disabled={uploading} onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              setUploading(true);
              try { setForm({ ...form, image_url: await uploadFile(f) }); }
              catch (err: any) { alert(err.message); }
              setUploading(false);
            }} />
          </label>
        </div>
        <button className="btn-primary w-full">Add</button>
      </form>
      <div className="lg:col-span-2">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button onClick={() => setKind("")} className={`rounded-full px-3 py-1 text-xs ${!kind ? "bg-brand-600 text-white" : "bg-slate-100"}`}>all</button>
          {KINDS.map((k) => <button key={k} onClick={() => setKind(k)} className={`rounded-full px-3 py-1 text-xs ${kind === k ? "bg-brand-600 text-white" : "bg-slate-100"}`}>{k.replace("_", " ")}</button>)}
          <button onClick={suggest} disabled={aiBusy} className="btn-primary ml-auto !px-3 !py-1 text-xs">{aiBusy ? "Thinking…" : "✨ AI suggest items"}</button>
        </div>
        {suggestions.length > 0 && (
          <div className="card mb-4 border-brand-200 bg-brand-50/50 p-4">
            <p className="mb-2 text-sm font-semibold">AI suggestions for your {biz2category(kind)} — tap to add:</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {suggestions.map((s, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg bg-white p-3 text-sm">
                  <div><p className="font-medium">{s.name}</p><p className="text-xs text-slate-500">₹{s.price} · {s.description}</p></div>
                  <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => addSuggestion(s)}>+ Add</button>
                </div>
              ))}
            </div>
          </div>
        )}
        <Table head={["Item", "Type", "Price", "Stock", "Prep", "Available", "Actions"]}>
          {rows.map((i) => (
            <tr key={i.id}>
              <td className="td font-medium">
                <div className="flex items-center gap-2">
                  {i.image_url ? <img src={assetUrl(i.image_url)} className="h-8 w-8 rounded object-cover" alt="" /> : <span className="flex h-8 w-8 items-center justify-center rounded bg-slate-100 text-sm">🛍️</span>}
                  {i.name}
                </div>
              </td>
              <td className="td">{i.kind}</td>
              <td className="td">₹{i.price}</td><td className="td">{i.stock ?? "∞"}</td>
              <td className="td">{i.prep_time_minutes ? `${i.prep_time_minutes}m` : "—"}</td>
              <td className="td"><Badge color={i.is_available ? "green" : "red"}>{i.is_available ? "yes" : "no"}</Badge></td>
              <td className="td"><button className="btn-danger !px-2 !py-1 text-xs" onClick={async () => { await api(`/api/business/catalog/${i.id}`, { method: "DELETE" }); load(); }}>Delete</button></td>
            </tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

function OrdersTab() {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => api("/api/business/orders").then(setRows);
  useEffect(() => { void load(); }, []);
  const setStatus = async (id: string, status: string) => {
    await api(`/api/business/orders/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); load();
  };
  const confirmPay = async (id: string) => {
    await api(`/api/business/orders/${id}/confirm-payment`, { method: "POST" }); load();
  };
  const rejectPay = async (id: string) => {
    await api(`/api/business/orders/${id}/reject-payment`, { method: "POST" }); load();
  };
  const FLOW = ["placed", "confirmed", "preparing", "ready", "completed"];
  return (
    <Table head={["Order", "Items", "Total", "Status", "Date", "Actions"]}>
      {rows.map((o) => {
        const items = JSON.parse(o.items_json || "[]");
        return (
          <tr key={o.id}>
            <td className="td font-mono text-xs">{o.order_number}{o.table_label && <span className="ml-1 rounded bg-brand-100 px-1.5 py-0.5 text-brand-700">{o.table_label}</span>}</td>
            <td className="td text-xs">{items.map((i: any) => `${i.qty}× ${i.name}`).join(", ")}</td>
            <td className="td">₹{o.total_amount}</td>
            <td className="td">
              <Badge color={statusColor(o.status)}>{o.status}</Badge>
              {o.payment_method === "cash" && o.status === "awaiting_payment" && (
                <span className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300">cash</span>
              )}
              {o.status === "awaiting_payment" && o.payment_claimed && o.payment_method !== "cash" && (
                <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">payment claimed</span>
              )}
              {o.guests && <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600 dark:bg-slate-700 dark:text-slate-300">{o.guests} guests</span>}
            </td>
            <td className="td">{new Date(o.created_at).toLocaleString()}</td>
            <td className="td">
              {o.status === "awaiting_payment" && o.payment_claimed ? (
                <span className="flex gap-1">
                  <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => confirmPay(o.id)}>{o.payment_method === "cash" ? "✓ Cash received" : "✓ Confirm paid"}</button>
                  <button className="btn-danger !px-2 !py-1 text-xs" onClick={() => rejectPay(o.id)}>Reject</button>
                </span>
              ) : o.status !== "completed" && o.status !== "cancelled" && o.status !== "awaiting_payment" ? (
                <select className="input !w-auto !py-1 text-xs" value={o.status}
                  onChange={(e) => setStatus(o.id, e.target.value)}>
                  {FLOW.map((s) => <option key={s} value={s}>{s}</option>)}
                  <option value="cancelled">cancelled</option>
                </select>
              ) : null}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

function BookingsTab() {
  const [rows, setRows] = useState<any[]>([]);
  const load = () => api("/api/business/bookings").then(setRows);
  useEffect(() => { void load(); }, []);
  const setStatus = async (id: string, status: string) => {
    await api(`/api/business/bookings/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }); load();
  };
  return (
    <Table head={["Booking", "When", "Guests", "Amount", "Status", "Actions"]}>
      {rows.map((b) => (
        <tr key={b.id}>
          <td className="td font-mono text-xs">{b.booking_number}</td>
          <td className="td">{new Date(b.start_at).toLocaleString()}</td>
          <td className="td">{b.guests}</td><td className="td">₹{b.total_amount}</td>
          <td className="td"><Badge color={statusColor(b.status)}>{b.status}</Badge></td>
          <td className="td">
            <select className="input !w-auto !py-1 text-xs" value={b.status} onChange={(e) => setStatus(b.id, e.target.value)}>
              {["pending", "confirmed", "checked_in", "completed", "cancelled", "no_show"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </td>
        </tr>
      ))}
    </Table>
  );
}

const EMP_ROLES = ["manager", "waiter", "kitchen", "receptionist", "housekeeping", "cashier", "stylist", "trainer", "staff"];

function EmployeesTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ email: "", password: "", full_name: "", phone: "", role: "staff" });
  const [roles, setRoles] = useState<Record<string, string>>(Object.fromEntries(EMP_ROLES.map((r) => [r, r])));
  const load = () => api("/api/business/employees").then(setRows);
  useEffect(() => {
    load();
    api("/api/business/employee-roles").then((r: any) => setRoles(r.roles)).catch(() => {});
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/business/employees", { method: "POST", body: JSON.stringify(form) });
    setForm({ email: "", password: "", full_name: "", phone: "", role: "staff" }); load();
  };
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">Add employee</h3>
        <Field label="Full name"><input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
        <Field label="Email"><input className="input" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
        <Field label="Mobile number"><input className="input" type="tel" inputMode="tel" autoComplete="tel" required minLength={8} maxLength={20} placeholder="+91 98765 43210" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
        <Field label="Password"><input className="input" type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
        <Field label="Role">
          <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            {Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <button className="btn-primary w-full">Add</button>
      </form>
      <div className="lg:col-span-2">
        <Table head={["Name", "Email", "Role", "Status", "Actions"]}>
          {rows.map((u) => (
            <tr key={u.id}><td className="td font-medium">{u.full_name}</td><td className="td">{u.email}</td>
              <td className="td"><Badge color="brand">{u.role}</Badge></td>
              <td className="td"><Badge color={statusColor(u.status)}>{u.status}</Badge></td>
              <td className="td"><button className="btn-danger !px-2 !py-1 text-xs" onClick={async () => { await api(`/api/business/employees/${u.id}`, { method: "DELETE" }); load(); }}>Remove</button></td></tr>
          ))}
        </Table>
      </div>
    </div>
  );
}

function QrTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [form, setForm] = useState({ target_type: "business", target_id: "", label: "" });
  const load = () => api("/api/business/qr").then(setRows);
  useEffect(() => { void load(); }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await api("/api/business/qr", { method: "POST", body: JSON.stringify({ ...form, target_id: form.target_id || null }) });
    setForm({ target_type: "business", target_id: "", label: "" }); load();
  };
  const qrUrl = (code: string) => qrImg(code);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card h-fit space-y-3 p-5">
        <h3 className="font-semibold">Generate QR code</h3>
        <Field label="Target type">
          <select className="input" value={form.target_type} onChange={(e) => setForm({ ...form, target_type: e.target.value })}>
            {["business", "table", "room", "product", "service", "employee", "attendance"].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        <Field label="Target ID (optional)"><input className="input" value={form.target_id} onChange={(e) => setForm({ ...form, target_id: e.target.value })} /></Field>
        <Field label="Label"><input className="input" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></Field>
        <button className="btn-primary w-full">Generate</button>
      </form>
      <div className="grid grid-cols-2 gap-4 lg:col-span-2">
        {rows.map((q) => (
          <div key={q.id} className="card flex items-center gap-4 p-4">
            <img src={qrUrl(q.code)} alt="QR" className="h-20 w-20" />
            <div className="flex-1">
              <p className="font-medium">{q.label || q.target_type}</p>
              <p className="text-xs text-slate-500">/{q.code} → {q.target_type}</p>
              <button className="btn-danger mt-2 !px-2 !py-1 text-xs" onClick={async () => { await api(`/api/business/qr/${q.id}`, { method: "DELETE" }); load(); }}>Delete</button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-500">No QR codes yet.</p>}
      </div>
    </div>
  );
}

function ReviewsTab() {
  const [rows, setRows] = useState<any[]>([]);
  const [replyFor, setReplyFor] = useState<string | null>(null);
  const [reply, setReply] = useState("");
  useEffect(() => { api("/api/business/reviews").then(setRows); }, []);
  const genReply = async (id: string) => {
    const r = await api(`/api/people/reviews/${id}/ai-reply`, { method: "POST" });
    setReply(r.ai_reply); setReplyFor(id);
  };
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.id} className="card p-4">
          <div className="flex items-center justify-between">
            <p className="font-medium">{"★".repeat(r.rating)} <span className="ml-2 text-sm text-slate-500">{r.title}</span></p>
            {r.sentiment && <Badge color={r.sentiment === "positive" ? "green" : r.sentiment === "negative" ? "red" : "amber"}>{r.sentiment}</Badge>}
          </div>
          <p className="mt-1 text-sm text-slate-600">{r.body}</p>
          {r.ai_reply && <p className="mt-2 rounded bg-brand-50 p-2 text-sm text-brand-800">Owner reply: {r.ai_reply}</p>}
          <div className="mt-2 flex gap-2">
            <button className="btn-secondary !px-3 !py-1 text-xs" onClick={() => genReply(r.id)}>✨ AI reply</button>
            {replyFor === r.id && reply && <p className="text-xs text-slate-500">{reply}</p>}
          </div>
        </div>
      ))}
      {rows.length === 0 && <p className="text-sm text-slate-500">No reviews yet.</p>}
    </div>
  );
}

function AnalyticsTab() {
  const [data, setData] = useState<any>(null);
  useEffect(() => { api("/api/business/analytics?days=30").then(setData).catch(() => {}); }, []);
  if (!data) return <Spinner />;
  const t = data.totals;
  return (
    <div>
      <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-5">
        {[["Orders", t.orders], ["Bookings", t.bookings], ["Revenue", `₹${t.revenue}`], ["QR scans", t.qr_scans], ["Avg rating", t.avg_rating ?? "—"]]
          .map(([l, v]) => <div key={l as string} className="card p-4"><p className="text-xs text-slate-500">{l}</p><p className="text-xl font-bold">{v}</p></div>)}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Daily orders & revenue (30d)</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Date</th><th>Orders</th><th>Revenue</th></tr></thead>
            <tbody>
              {data.daily.map((d: any) => (
                <tr key={d.date} className="border-t"><td className="py-1.5">{d.date}</td><td>{d.orders}</td><td>₹{d.revenue.toFixed(0)}</td></tr>
              ))}
              {data.daily.length === 0 && <tr><td colSpan={3} className="py-3 text-slate-400">No activity yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="card p-5">
          <h3 className="mb-3 font-semibold">Top items by revenue</h3>
          {data.top_items.length === 0 ? <p className="text-sm text-slate-500">No sales yet.</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Item</th><th>Qty</th><th>Revenue</th></tr></thead>
              <tbody>
                {data.top_items.map((i: any) => (
                  <tr key={i.name} className="border-t"><td className="py-1.5">{i.name}</td><td>{i.qty}</td><td>₹{i.revenue.toFixed(0)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function SubscriptionTab() {
  const [sub, setSub] = useState<any>(null);
  const [plans, setPlans] = useState<any[]>([]);
  const [cycle, setCycle] = useState("monthly");
  const [method, setMethod] = useState<"upi" | "razorpay">("upi");
  const [message, setMessage] = useState("");
  const [paying, setPaying] = useState(false);
  const [checkoutData, setCheckoutData] = useState<any>(null);
  const [claimed, setClaimed] = useState(false);
  const apiBase = import.meta.env.VITE_API_URL || "";
  const load = async () => {
    setSub(await api("/api/business/subscription").catch(() => null));
    setPlans(await api("/api/business/plans").catch(() => []));
  };
  useEffect(() => { load(); }, []);
  const checkout = async (plan: any) => {
    setPaying(true); setMessage(""); setCheckoutData(null); setClaimed(false);
    try {
      const res = await api("/api/business/subscription/checkout", {
        method: "POST",
        body: JSON.stringify({ plan_id: plan.id, billing_cycle: cycle, payment_method: method }),
      });
      // Direct UPI: show QR + intent; company confirms receipt manually.
      if (res.upi) {
        setCheckoutData(res);
        return;
      }
      const config = await api("/api/payments/config");
      const verifyPayment = async (payment: any) => {
        const result = await api("/api/payments/verify", {
          method: "POST",
          body: JSON.stringify({
            razorpay_order_id: payment.razorpay_order_id,
            razorpay_payment_id: payment.razorpay_payment_id,
            razorpay_signature: payment.razorpay_signature,
          }),
        });
        setMessage("Subscription payment confirmed and plan activated.");
        await load();
        return result;
      };
      if (!config.key_id || config.test_mode) {
        await verifyPayment({
          razorpay_order_id: res.payment.razorpay_order_id,
          razorpay_payment_id: `pay_sub_${Date.now()}`,
          razorpay_signature: "test_signature_for_local_development",
        });
      } else {
        const rzp = new (window as any).Razorpay({
          key: config.key_id,
          amount: res.payment.amount,
          currency: res.payment.currency,
          order_id: res.payment.razorpay_order_id,
          name: "Business Platform",
          description: `${plan.name} subscription`,
          handler: (response: any) => verifyPayment(response),
          modal: { ondismiss: () => setPaying(false) },
          theme: { color: "#4f46e5" },
        });
        rzp.open();
        return;
      }
    } catch (err: any) {
      setMessage(err.message || "Subscription checkout failed");
    } finally { setPaying(false); }
  };
  const claimUpi = async () => {
    if (!checkoutData?.payment?.id) return;
    try {
      await api("/api/payments/upi/claim", {
        method: "POST", body: JSON.stringify({ payment_id: checkoutData.payment.id }),
      });
      setClaimed(true);
      setMessage("Payment marked as sent. The company will confirm receipt and activate your plan.");
    } catch (err: any) {
      setMessage(err.message || "Could not mark payment as sent");
    }
  };
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="card p-5">
        <h3 className="font-semibold">Current subscription</h3>
        {sub ? (
          <div className="mt-3 space-y-1 text-sm">
            <p>Plan: <b>{sub.plan?.name}</b></p>
            <p>Status: <Badge color={statusColor(sub.status)}>{sub.status}</Badge></p>
            <p>Billing: {sub.billing_cycle}</p>
            <p>Current period ends: {new Date(sub.current_period_end).toLocaleDateString()}</p>
            {sub.trial_ends_at && <p>Trial ends: {new Date(sub.trial_ends_at).toLocaleDateString()}</p>}
          </div>
        ) : <p className="mt-3 text-sm text-slate-500">No subscription.</p>}
      </div>
      <div>
        <div className="mb-3 flex flex-wrap gap-2">
          {["monthly", "annual"].map((c) => (
            <button key={c} onClick={() => setCycle(c)} className={`rounded-full px-3 py-1 text-xs ${cycle === c ? "bg-brand-600 text-white" : "bg-slate-100"}`}>{c}</button>
          ))}
        </div>
        <div className="mb-3 flex flex-wrap gap-2">
          <button onClick={() => setMethod("upi")} className={`rounded-full px-3 py-1 text-xs ${method === "upi" ? "bg-emerald-600 text-white" : "bg-slate-100"}`}>UPI (direct to company)</button>
          <button onClick={() => setMethod("razorpay")} className={`rounded-full px-3 py-1 text-xs ${method === "razorpay" ? "bg-brand-600 text-white" : "bg-slate-100"}`}>Razorpay</button>
        </div>
        {message && <p className="mb-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          {plans.map((p) => (
            <div key={p.id} className={`card p-5 ${sub?.plan?.id === p.id ? "border-brand-500" : ""}`}>
              <h4 className="font-semibold">{p.name}</h4>
              <p className="mt-1 text-2xl font-bold">₹{cycle === "monthly" ? p.monthly_price : Math.round(p.annual_price / 12)}<span className="text-sm font-normal text-slate-500">/mo</span></p>
              <p className="text-xs text-slate-500">{p.trial_days}-day free trial · up to {p.max_employees} employees</p>
              <p className="mt-2 text-xs text-slate-500">{p.description}</p>
              {sub?.plan?.id === p.id ? (
                <p className="mt-3 text-xs font-medium text-emerald-600">Current active plan</p>
              ) : (
                <button disabled={paying || p.monthly_price === 0 && cycle === "monthly" && p.annual_price === 0}
                  onClick={() => checkout(p)}
                  className="btn-primary mt-3 w-full text-sm">
                  {paying ? "Processing…" : method === "upi" ? `Pay via UPI` : `Choose ${p.name}`}
                </button>
              )}
            </div>
          ))}
        </div>
        {checkoutData?.upi && (
          <div className="card animate-pop mt-4 max-w-md border-2 border-emerald-300 p-5">
            <h4 className="font-semibold">Pay ₹{checkoutData.upi.amount} via UPI</h4>
            <p className="mt-1 text-sm text-slate-500">Scan with GPay/PhonePe/Paytm or tap to pay. Money goes directly to the company.</p>
            <div className="mt-3 flex items-center gap-4">
              <img src={`${apiBase}${checkoutData.upi.qr_url}`} alt="UPI QR" className="h-40 w-40 rounded-lg border" />
              <div className="space-y-2">
                <p className="text-sm"><span className="text-slate-500">Pay to:</span> <b>{checkoutData.upi.payee_name}</b></p>
                <p className="text-sm"><span className="text-slate-500">UPI ID:</span> <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{checkoutData.upi.vpa}</code></p>
                <p className="text-xs text-slate-400">Ref: {checkoutData.upi.reference}</p>
                <a className="btn-primary inline-block !py-2 text-sm" href={checkoutData.upi.intent_url}>Open UPI app to pay</a>
              </div>
            </div>
            {claimed ? (
              <p className="mt-3 text-sm text-emerald-700">Marked as paid — awaiting company confirmation.</p>
            ) : (
              <button className="btn-secondary mt-3 w-full text-sm" onClick={claimUpi}>I've paid — notify company</button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
