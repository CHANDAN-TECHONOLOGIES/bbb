import { useEffect, useState } from "react";
import { api, assetUrl } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { PageHeader, Badge, statusColor, Field } from "../../components/ui";
import {
  RefreshCw, Banknote, QrCode, Clock, Store, ClipboardList, CalendarCheck,
  PartyPopper, ExternalLink, AlertCircle, Wallet,
} from "lucide-react";

const ROLE_LABELS: Record<string, string> = {
  waiter: "Waiter", kitchen: "Kitchen", receptionist: "Reception", housekeeping: "Housekeeping",
  cashier: "Cashier", stylist: "Stylist", trainer: "Trainer", staff: "Staff", manager: "Manager",
};

const ORDER_FLOW = ["placed", "confirmed", "preparing", "ready", "completed"];
const BOOKING_FLOW = ["pending", "confirmed", "checked_in", "completed"];

function parseJson(raw: string | null | undefined): any[] {
  try { return JSON.parse(raw || "[]"); } catch { return []; }
}
function minutesAgo(iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
function isToday(iso: string): boolean {
  const d = new Date(iso); const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
}
function inr(n: number): string {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

export default function EmployeeDashboard() {
  const { user } = useAuth();
  const [orders, setOrders] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [biz, setBiz] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [attendanceCode, setAttendanceCode] = useState("");
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [orderFilter, setOrderFilter] = useState("all");
  const [bookingFilter, setBookingFilter] = useState("upcoming");

  const load = async () => {
    setSyncing(true);
    await Promise.allSettled([
      api("/api/business/orders").then(setOrders),
      api("/api/business/bookings").then(setBookings),
      api("/api/business/me").then(setBiz),
      api("/api/business/dashboard").then(setStats),
    ]);
    setLastSync(new Date());
    setSyncing(false);
  };
  useEffect(() => { void load(); }, []);
  // Live refresh — new orders appear without manual reload
  useEffect(() => {
    const iv = setInterval(() => void load(), 10000);
    return () => clearInterval(iv);
  }, []);

  if (!user) return null;
  const role = user.role || "staff";
  const label = ROLE_LABELS[role] || role;

  const seesOrders = ["waiter", "kitchen", "cashier", "staff", "manager"].includes(role);
  const seesBookings = ["receptionist", "stylist", "trainer", "staff", "manager"].includes(role);
  const seesPayments = ["cashier", "manager", "owner"].includes(role);

  const pendingPay = orders.filter((o) => o.status === "awaiting_payment" && o.payment_claimed);
  const openOrders = orders.filter((o) => !["completed", "cancelled", "awaiting_payment"].includes(o.status));
  const completedToday = orders.filter((o) => o.status === "completed" && isToday(o.created_at));
  const activeBookings = bookings
    .filter((b) => ["pending", "confirmed", "checked_in"].includes(b.status))
    .sort((a, b) => new Date(a.start_at).getTime() - new Date(b.start_at).getTime());
  const revenueToday = completedToday.reduce((s, o) => s + (o.total_amount || 0), 0);

  const visibleOrders = openOrders.filter((o) => {
    if (orderFilter === "new") return o.status === "placed";
    if (orderFilter === "progress") return ["confirmed", "preparing"].includes(o.status);
    if (orderFilter === "ready") return o.status === "ready";
    return true;
  });
  const visibleBookings = activeBookings.filter((b) => {
    if (bookingFilter === "today") return isToday(b.start_at);
    if (bookingFilter === "upcoming") return new Date(b.start_at) >= new Date(new Date().setHours(0, 0, 0, 0));
    return true;
  });

  const act = async (key: string, path: string, method = "PATCH", body?: any) => {
    setBusy(key); setError("");
    try {
      await api(path, { method, body: body ? JSON.stringify(body) : undefined });
      await load();
    } catch (e: any) {
      setError(e.message || "Action failed");
    } finally {
      setBusy("");
    }
  };
  const setOrder = (id: string, status: string) => act(`order:${id}:${status}`, `/api/business/orders/${id}`, "PATCH", { status });
  const confirmPay = (id: string) => act(`pay:${id}:confirm`, `/api/business/orders/${id}/confirm-payment`, "POST");
  const rejectPay = (id: string) => act(`pay:${id}:reject`, `/api/business/orders/${id}/reject-payment`, "POST");
  const setBooking = (id: string, status: string) => act(`booking:${id}:${status}`, `/api/business/bookings/${id}`, "PATCH", { status });

  const orderActions = (o: any): { label: string; status: string; primary?: boolean; danger?: boolean }[] => {
    const acts: { label: string; status: string; primary?: boolean; danger?: boolean }[] = [];
    if (role === "kitchen") {
      if (o.status === "confirmed") acts.push({ label: "Start prep", status: "preparing", primary: true });
      if (o.status === "preparing") acts.push({ label: "Mark ready", status: "ready", primary: true });
    }
    if (role === "waiter") {
      if (["placed", "confirmed"].includes(o.status)) acts.push({ label: "Confirm order", status: "confirmed" });
      if (o.status === "ready") acts.push({ label: "Serve & complete", status: "completed", primary: true });
    }
    if (role === "cashier" && ["placed", "confirmed", "preparing", "ready"].includes(o.status)) {
      acts.push({ label: o.payment_method === "cash" ? "Cash received" : "Settle order", status: "completed", primary: true });
    }
    if (["manager", "cashier"].includes(role) && !["completed", "cancelled"].includes(o.status)) {
      acts.push({ label: "Cancel", status: "cancelled", danger: true });
    }
    return acts;
  };

  const bookingActions = (b: any): { label: string; status: string; primary?: boolean }[] => {
    const acts: { label: string; status: string; primary?: boolean }[] = [];
    if (b.status === "pending") acts.push({ label: "Confirm", status: "confirmed", primary: true });
    if (b.status === "confirmed") acts.push({ label: "Check in", status: "checked_in" }, { label: "Complete", status: "completed" });
    if (b.status === "checked_in") acts.push({ label: "Complete", status: "completed", primary: true });
    return acts;
  };

  return (
    <div className="pb-4">
      {/* Business header — always visible, never a blank page */}
      <div className="card animate-fade-up mb-4 flex items-center gap-3 p-4">
        {biz?.logo_url ? (
          <img src={assetUrl(biz.logo_url)} alt="" className="h-12 w-12 rounded-xl object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-fuchsia-500 text-white"><Store size={22} /></div>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold dark:text-slate-100">{biz?.name || "Your business"}</p>
          <p className="text-xs text-slate-500">{label} · {user.full_name}</p>
        </div>
        {biz?.slug && (
          <a href={`/business/${biz.slug}`} target="_blank" rel="noreferrer" className="btn-secondary !px-3 !py-1.5 text-xs">
            <ExternalLink size={12} className="mr-1 inline" />Public page
          </a>
        )}
        <button className="btn-secondary !px-3 !py-1.5 text-xs" onClick={() => void load()} disabled={syncing}>
          <RefreshCw size={12} className={`mr-1 inline ${syncing ? "animate-spin" : ""}`} />Sync
        </button>
      </div>

      {error && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-600 dark:bg-red-900/20 dark:text-red-300">{error}</p>}

      {/* Shift summary strip */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { icon: ClipboardList, label: "Open orders", value: stats?.open_orders ?? openOrders.length, tone: "text-brand-600 bg-brand-50 dark:bg-brand-900/30" },
          { icon: Banknote, label: "To confirm", value: pendingPay.length, tone: "text-amber-600 bg-amber-50 dark:bg-amber-900/30" },
          { icon: CalendarCheck, label: "Bookings", value: stats?.upcoming_bookings ?? activeBookings.length, tone: "text-violet-600 bg-violet-50 dark:bg-violet-900/30" },
          { icon: Wallet, label: "Revenue today", value: inr(stats?.revenue_today ?? revenueToday), tone: "text-emerald-600 bg-emerald-50 dark:bg-emerald-900/30" },
        ].map((s) => (
          <div key={s.label} className="card flex flex-col items-center gap-1 p-3 text-center">
            <span className={`flex h-8 w-8 items-center justify-center rounded-lg ${s.tone}`}><s.icon size={15} /></span>
            <span className="text-lg font-bold leading-none dark:text-slate-100">{s.value}</span>
            <span className="text-[11px] text-slate-500">{s.label}</span>
          </div>
        ))}
      </div>

      <PageHeader title={`${label} Dashboard`} subtitle="Live shift view" />
      <p className="mb-4 flex items-center gap-1.5 text-xs text-slate-400">
        <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
        Live · updated {lastSync ? lastSync.toLocaleTimeString() : "…"}
      </p>

      {/* Payment confirmations — cashier/manager/owner */}
      {seesPayments && pendingPay.length > 0 && (
        <section className="mb-6">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><Banknote size={16} className="text-emerald-600" /> Payments to confirm ({pendingPay.length})</h3>
          <div className="space-y-3">
            {pendingPay.map((o) => (
              <div key={o.id} className="card animate-pop border-l-4 border-amber-400 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-semibold">{o.order_number}
                      {o.table_label && <span className="ml-2 rounded bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">{o.table_label}</span>}
                      {o.guests ? <span className="ml-1 text-xs text-slate-500">· {o.guests} guests</span> : null}
                    </p>
                    <p className="text-xs text-slate-500">{o.customer_name || "Customer"}{o.customer_phone ? ` · ${o.customer_phone}` : ""}</p>
                    <p className="text-xs text-slate-500">{parseJson(o.items_json).map((i: any) => `${i.qty}× ${i.name}`).join(", ")}</p>
                  </div>
                  <p className="font-bold">{inr(o.total_amount)}</p>
                </div>
                {o.notes && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-900/20 dark:text-amber-200"><AlertCircle size={12} className="mr-1 inline" />{o.notes}</p>}
                <p className="mt-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                  {o.payment_method === "cash" ? "Customer will pay cash" : "Customer marked as paid"}
                </p>
                <div className="mt-3 flex gap-2">
                  <button className="btn-primary flex-1 !py-2 text-sm" disabled={!!busy} onClick={() => confirmPay(o.id)}>
                    {o.payment_method === "cash" ? "Cash received" : "Payment received"}
                  </button>
                  <button className="btn-danger !px-4 !py-2 text-sm" disabled={!!busy} onClick={() => rejectPay(o.id)}>Reject</button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Orders — card layout (mobile friendly) */}
      {seesOrders && (
        <section className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Orders ({visibleOrders.length})</h3>
            <div className="flex gap-1">
              {[["all", "All"], ["new", "New"], ["progress", "In progress"], ["ready", "Ready"]].map(([key, text]) => (
                <button key={key} onClick={() => setOrderFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] ${orderFilter === key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          {visibleOrders.length === 0 ? (
            <div className="card flex flex-col items-center gap-2 p-6 text-center">
              <ClipboardList size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500">No open orders right now — new ones appear here automatically.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleOrders.map((o) => {
                const items = parseJson(o.items_json);
                const stepIdx = ORDER_FLOW.indexOf(o.status);
                const actions = orderActions(o);
                return (
                  <div key={o.id} className="card animate-fade-up p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold">{o.order_number}
                          {o.table_label && <span className="ml-2 rounded bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700 dark:bg-brand-900/40 dark:text-brand-300">{o.table_label}</span>}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">{o.customer_name || "Customer"}{o.customer_phone ? ` · ${o.customer_phone}` : ""} · {minutesAgo(o.created_at)}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{items.map((i: any) => `${i.qty}× ${i.name}`).join(", ")}</p>
                        {o.notes && <p className="mt-1 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300"><AlertCircle size={12} className="mt-0.5 shrink-0" />{o.notes}</p>}
                        <p className="mt-0.5 text-xs text-slate-400">{o.guests ? `${o.guests} guests · ` : ""}{o.payment_method === "cash" ? "cash" : "online"}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-bold">{inr(o.total_amount)}</p>
                        <Badge color={statusColor(o.status)}>{o.status}</Badge>
                      </div>
                    </div>
                    {/* progress dots */}
                    <div className="mt-2 flex gap-1">
                      {ORDER_FLOW.map((s, i) => (
                        <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= stepIdx ? "bg-brand-500" : "bg-slate-200 dark:bg-slate-700"}`} />
                      ))}
                    </div>
                    {actions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {actions.map((a) => (
                          <button key={a.status}
                            className={`flex-1 ${a.primary ? "btn-primary" : a.danger ? "btn-danger" : "btn-secondary"} !py-2.5 text-sm font-semibold`}
                            disabled={!!busy}
                            onClick={() => setOrder(o.id, a.status)}>
                            {busy === `order:${o.id}:${a.status}` ? "Working…" : a.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Bookings — card layout */}
      {seesBookings && (
        <section className="mb-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold">Bookings ({visibleBookings.length})</h3>
            <div className="flex gap-1">
              {[["upcoming", "Upcoming"], ["today", "Today"], ["all", "All"]].map(([key, text]) => (
                <button key={key} onClick={() => setBookingFilter(key)}
                  className={`rounded-full px-2.5 py-1 text-[11px] ${bookingFilter === key ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>
                  {text}
                </button>
              ))}
            </div>
          </div>
          {visibleBookings.length === 0 ? (
            <div className="card flex flex-col items-center gap-2 p-6 text-center">
              <CalendarCheck size={28} className="text-slate-300 dark:text-slate-600" />
              <p className="text-sm text-slate-500">No upcoming bookings.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleBookings.map((b) => {
                const stepIdx = BOOKING_FLOW.indexOf(b.status);
                const actions = bookingActions(b);
                return (
                  <div key={b.id} className="card animate-fade-up p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold">{b.booking_number}</p>
                        <p className="mt-0.5 truncate text-xs text-slate-500">{b.customer_name || "Customer"}{b.customer_phone ? ` · ${b.customer_phone}` : ""}</p>
                        <p className="text-xs text-slate-500">{b.item_name || "Booking"} · {b.guests} guest(s) · {inr(b.total_amount)}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500"><Clock size={12} /> {new Date(b.start_at).toLocaleString()}</p>
                        {b.notes && <p className="mt-1 flex items-start gap-1 text-xs text-amber-700 dark:text-amber-300"><AlertCircle size={12} className="mt-0.5 shrink-0" />{b.notes}</p>}
                      </div>
                      <div className="shrink-0 text-right">
                        <Badge color={statusColor(b.status)}>{b.status}</Badge>
                      </div>
                    </div>
                    <div className="mt-2 flex gap-1">
                      {BOOKING_FLOW.map((s, i) => (
                        <div key={s} className={`h-1.5 flex-1 rounded-full ${i <= stepIdx ? "bg-violet-500" : "bg-slate-200 dark:bg-slate-700"}`} />
                      ))}
                    </div>
                    {actions.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {actions.map((a) => (
                          <button key={a.status}
                            className={`${a.primary ? "btn-primary" : "btn-secondary"} flex-1 !py-2 text-sm font-semibold`}
                            disabled={!!busy}
                            onClick={() => setBooking(b.id, a.status)}>
                            {a.label}
                          </button>
                        ))}
                        {["manager", "receptionist"].includes(role) && (
                          <button className="btn-danger !px-3 !py-2 text-sm" disabled={!!busy} onClick={() => setBooking(b.id, "cancelled")}>Cancel</button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Attendance QR check-in */}
      {(["housekeeping", "trainer", "staff", "manager"].includes(role) || role === "waiter") && (
        <section className="card max-w-md p-5">
          <h3 className="flex items-center gap-2 font-semibold"><QrCode size={16} /> Attendance check-in</h3>
          <p className="mt-1 text-sm text-slate-500">Scan your QR attendance code or enter it here.</p>
          <div className="mt-3 flex gap-2">
            <div className="flex-1"><Field label="Code"><input className="input" placeholder="QR / attendance code" value={attendanceCode} onChange={(e) => setAttendanceCode(e.target.value)} /></Field></div>
            <button className="btn-primary mt-6" disabled={!!busy} onClick={async () => {
              setBusy("attendance"); setError("");
              try {
                const r = await api(`/api/people/qr/${attendanceCode}`);
                alert(`Checked in: ${r.target?.label || r.target?.type || "OK"}`);
                setAttendanceCode("");
              } catch (e: any) { setError(e.message); }
              finally { setBusy(""); }
            }}>Check in</button>
          </div>
        </section>
      )}

      {!openOrders.length && !activeBookings.length && !pendingPay.length && (
        <div className="card flex flex-col items-center gap-2 p-8 text-center">
          <PartyPopper size={32} className="text-emerald-500" />
          <p className="font-medium dark:text-slate-100">All caught up!</p>
          <p className="text-sm text-slate-500">
            {role === "housekeeping" ? "No tasks assigned — check back later or use attendance check-in below."
              : role === "kitchen" ? "Kitchen is clear — new orders will appear here as soon as customers order."
              : "Nothing pending right now. This page refreshes automatically every 10 seconds."}
          </p>
        </div>
      )}
    </div>
  );
}
