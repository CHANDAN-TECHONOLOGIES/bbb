import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api, assetUrl, auth } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { PageHeader, Table, Badge, statusColor, Field } from "../../components/ui";
import ThemeToggle from "../../components/ThemeToggle";
import MobileTabBar from "../../components/MobileTabBar";

const TRACK_STEPS = ["awaiting_payment", "placed", "confirmed", "preparing", "ready", "completed"];
const STEP_LABELS: Record<string, string> = {
  awaiting_payment: "Awaiting payment", placed: "Order placed", confirmed: "Confirmed",
  preparing: "Preparing", ready: "Ready", completed: "Completed", cancelled: "Cancelled",
};

function OrderTracker({ orderId }: { orderId: string }) {
  const [t, setT] = useState<any>(null);
  useEffect(() => {
    let alive = true;
    const load = () => api(`/api/people/orders/${orderId}/track`).then((d) => alive && setT(d)).catch(() => {});
    load();
    const iv = setInterval(load, 5000); // live polling
    return () => { alive = false; clearInterval(iv); };
  }, [orderId]);
  if (!t) return <div className="skeleton h-24 rounded-lg" />;
  const idx = TRACK_STEPS.indexOf(t.status);
  const pct = t.status === "cancelled" ? 0 : Math.round(((idx < 0 ? 0 : idx) / (TRACK_STEPS.length - 1)) * 100);
  return (
    <div className="card animate-pop mt-3 p-4">
      <div className="flex items-center justify-between">
        <p className="font-mono text-sm">{t.order_number} · {t.business?.name}</p>
        <Badge color={statusColor(t.status)}>{t.payment_claimed && t.status === "awaiting_payment" ? "Payment sent" : STEP_LABELS[t.status] || t.status}</Badge>
      </div>
      {t.status !== "cancelled" && (
        <div className="progress-track mt-3"><div className="progress-fill" style={{ width: `${pct}%` }} /></div>
      )}
      <div className="mt-2 flex justify-between text-xs text-slate-400">
        {TRACK_STEPS.filter((s) => s !== "awaiting_payment").map((s) => (
          <span key={s} className={TRACK_STEPS.indexOf(s) <= idx ? "text-brand-600 font-medium" : ""}>{STEP_LABELS[s]}</span>
        ))}
      </div>
      <p className="mt-2 text-xs text-slate-400">
        {t.items.map((i: any) => `${i.qty}× ${i.name}`).join(", ")} · ₹{t.total_amount}
        {t.table_label && ` · ${t.table_label}`}
        {t.guests ? ` · ${t.guests} guests` : ""}
        {t.payment_method === "cash" && t.status === "awaiting_payment" && " · pay cash on pickup"}
      </p>
    </div>
  );
}

function SettingsPanel({ user, onSaved }: { user: any; onSaved: () => void }) {
  const [name, setName] = useState(user.full_name || "");
  const [phone, setPhone] = useState(user.phone || "");
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const saveProfile = async () => {
    setBusy(true); setMsg(""); setErr("");
    try {
      await auth.updateMe({ full_name: name, phone });
      setMsg("Profile updated."); onSaved();
    } catch (e: any) { setErr(e.message || "Update failed"); }
    setBusy(false);
  };

  const savePassword = async () => {
    setBusy(true); setMsg(""); setErr("");
    try {
      await auth.changePassword(cur, next);
      setMsg("Password changed."); setCur(""); setNext("");
    } catch (e: any) { setErr(e.message || "Could not change password"); }
    setBusy(false);
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card p-5">
        <h3 className="mb-3 font-semibold">Profile</h3>
        <div className="space-y-3">
          <Field label="Full name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Mobile number"><input className="input" type="tel" placeholder="+91 98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
          <Field label="Email"><input className="input bg-slate-50" value={user.email} disabled /></Field>
          <button className="btn-primary" disabled={busy} onClick={saveProfile}>Save profile</button>
        </div>
      </div>
      <div className="card p-5">
        <h3 className="mb-3 font-semibold">Change password</h3>
        <div className="space-y-3">
          <Field label="Current password"><input className="input" type="password" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
          <Field label="New password (min 8 chars)"><input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
          <button className="btn-primary" disabled={busy || !cur || next.length < 8} onClick={savePassword}>Update password</button>
        </div>
      </div>
      {msg && <p className="rounded-lg bg-green-50 p-3 text-sm text-green-700 md:col-span-2 dark:bg-green-900/20 dark:text-green-300">{msg}</p>}
      {err && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600 md:col-span-2 dark:bg-red-900/20 dark:text-red-300">{err}</p>}
    </div>
  );
}

export default function Account() {
  const { user, logout, refresh } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState("orders");
  const [orders, setOrders] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [favs, setFavs] = useState<any[]>([]);
  const [tracking, setTracking] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    api("/api/people/orders").then(setOrders).catch(() => {});
    api("/api/people/bookings").then(setBookings).catch(() => {});
    api("/api/people/notifications").then(setNotifs).catch(() => {});
    api("/api/people/favorites").then(setFavs).catch(() => {});
  }, [user]);

  const cancelBooking = async (id: string) => {
    setCancelling(id);
    try {
      await api(`/api/people/bookings/${id}/cancel`, { method: "POST" });
      setBookings((items) => items.map((b) => b.id === id ? { ...b, status: "cancelled" } : b));
    } finally { setCancelling(null); }
  };

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="card p-8 text-center">
          <p className="mb-4">Sign in to view your account.</p>
          <Link to="/login/customer" className="btn-primary">Sign in</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/discover" className="text-sm text-slate-600">← Discover</Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button className="btn-secondary !py-1.5 text-xs" onClick={() => { logout(); navigate("/"); }}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-6 py-8">
        <PageHeader title={user.full_name} subtitle={user.email} />
        <div className="mb-5 flex gap-2">
          {["orders", "bookings", "favorites", "notifications", "settings"].map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`rounded-lg px-4 py-2 text-sm capitalize ${tab === t ? "bg-brand-600 text-white" : "bg-white border"}`}>{t}</button>
          ))}
        </div>

        {tab === "orders" && (
          <>
            {tracking && <OrderTracker orderId={tracking} />}
            <Table head={["Order", "Business", "Total", "Status", "Date", ""]}>
              {orders.map((o) => (
                <tr key={o.id} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50" onClick={() => setTracking(tracking === o.id ? null : o.id)}>
                  <td className="td font-mono text-xs">{o.order_number}</td>
                  <td className="td">{o.business_name || o.business_id.slice(0, 8)}{o.table_label && <span className="ml-1 rounded bg-brand-100 px-1.5 py-0.5 text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">{o.table_label}</span>}</td>
                  <td className="td">₹{o.total_amount}</td>
                  <td className="td"><Badge color={statusColor(o.status)}>{o.status}</Badge></td>
                  <td className="td">{new Date(o.created_at).toLocaleString()}</td>
                  <td className="td text-brand-600">{tracking === o.id ? "▲" : "Track →"}</td>
                </tr>
              ))}
              {orders.length === 0 && <tr><td className="td" colSpan={6}>No orders yet.</td></tr>}
            </Table>
          </>
        )}
        {tab === "bookings" && (
          <Table head={["Booking", "Business", "When", "Guests", "Amount", "Status", ""]}>
            {bookings.map((b) => (
              <tr key={b.id}><td className="td font-mono text-xs">{b.booking_number}</td>
                <td className="td">{b.business_name || "—"}</td>
                <td className="td">{new Date(b.start_at).toLocaleString()}</td><td className="td">{b.guests}</td>
                <td className="td">₹{b.total_amount}</td><td className="td"><Badge color={statusColor(b.status)}>{b.status}</Badge></td>
                <td className="td">{!["completed", "cancelled", "no_show"].includes(b.status) && (
                  <button disabled={cancelling === b.id} onClick={() => cancelBooking(b.id)} className="text-xs text-red-600 hover:underline">
                    {cancelling === b.id ? "Cancelling…" : "Cancel"}
                  </button>
                )}</td></tr>
            ))}
            {bookings.length === 0 && <tr><td className="td" colSpan={7}>No bookings yet.</td></tr>}
          </Table>
        )}
        {tab === "favorites" && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {favs.map((f) => (
              <Link key={f.id} to={`/business/${f.slug}`} className="card flex items-center gap-3 p-4 hover:shadow">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-xl">{f.logo_url ? <img src={assetUrl(f.logo_url)} className="h-12 w-12 rounded-full object-cover" alt="" /> : "🏪"}</div>
                <div><p className="font-medium">{f.name}</p><p className="text-xs text-slate-500">{f.category} · {f.city || ""}</p></div>
              </Link>
            ))}
            {favs.length === 0 && <p className="text-sm text-slate-500">No favorites yet — tap the heart on any business page.</p>}
          </div>
        )}
        {tab === "notifications" && (
          <div className="space-y-2">
            {notifs.map((n) => (
              <div key={n.id} className={`card p-4 ${n.is_read ? "opacity-60" : ""}`}>
                <p className="font-medium">{n.title}</p>
                {n.body && <p className="text-sm text-slate-500">{n.body}</p>}
                <p className="mt-1 text-xs text-slate-400">{new Date(n.created_at).toLocaleString()}</p>
              </div>
            ))}
            {notifs.length === 0 && <p className="text-sm text-slate-500">No notifications.</p>}
          </div>
        )}
        {tab === "settings" && <SettingsPanel user={user} onSaved={refresh} />}
      </div>
      <MobileTabBar />
    </div>
  );
}
