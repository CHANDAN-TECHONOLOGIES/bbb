import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api, assetUrl, bizQrImg } from "../../lib/api";
import { useAuth } from "../../lib/auth";
import { Badge, Field, Spinner } from "../../components/ui";
import { Star, MapPin, Phone, ArrowLeft, Heart, Navigation, QrCode, Share2 } from "lucide-react";
import { themeFor } from "../../lib/themes";
import ThemeToggle from "../../components/ThemeToggle";
import MobileTabBar from "../../components/MobileTabBar";
import AiChat from "../../components/AiChat";

export default function PublicBusiness() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();
  const tableCode = searchParams.get("table");
  const { user } = useAuth();
  const isStaff = !!user && ["business_owner", "business_employee"].includes(user.user_type);
  const [biz, setBiz] = useState<any>(null);
  const [error, setError] = useState("");
  const [tableInfo, setTableInfo] = useState<any>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [bookingItem, setBookingItem] = useState<any>(null);
  const [bookingAt, setBookingAt] = useState("");
  const [review, setReview] = useState({ rating: 5, title: "", body: "" });
  const [fav, setFav] = useState(false);
  const [orderMsg, setOrderMsg] = useState("");
  const [paying, setPaying] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [upiInfo, setUpiInfo] = useState<any>(null);   // {order, ...upi}
  const [claimed, setClaimed] = useState(false);
  const [eta, setEta] = useState<number | null>(null);
  const [guests, setGuests] = useState(2);
  const [payMethod, setPayMethod] = useState<"online" | "cash">("online");
  const apiBase = import.meta.env.VITE_API_URL || "";

  const toggleFav = async () => {
    if (!isPerson) { alert("Sign in as a customer to save favorites."); return; }
    if (fav) await api(`/api/people/favorites/${biz?.id}`, { method: "DELETE" });
    else await api(`/api/people/favorites/${biz?.id}`, { method: "POST" });
    setFav(!fav);
  };

  const load = () => api(`/api/people/businesses/${slug}`).then(setBiz).catch((e) => setError(e.message));
  const loadTable = () => {
    if (!tableCode) return;
    api(`/api/people/tables/${tableCode}/status`).then((t) => {
      setTableInfo(t);
      if (t?.table?.seats) setGuests((g) => (g === 2 ? Math.min(t.table.seats, 8) : g));
    }).catch(() => setTableInfo(null));
  };
  useEffect(() => { load(); }, [slug]);
  useEffect(() => { loadTable(); }, [tableCode]);
  // Live-refresh table order status while in table mode
  useEffect(() => {
    if (!tableCode) return;
    const iv = setInterval(loadTable, 8000);
    return () => clearInterval(iv);
  }, [tableCode]);
  // Live ETA estimate whenever the cart changes (must run before early returns)
  useEffect(() => {
    const items = Object.entries(cart).filter(([, q]) => q > 0)
      .map(([id, qty]) => ({ catalog_item_id: id, qty }));
    if (!items.length || !biz?.slug) { setEta(null); return; }
    const t = setTimeout(() => {
      api("/api/people/businesses/" + biz.slug + "/estimate", {
        method: "POST", body: JSON.stringify({ items }),
      }).then((r) => setEta(r.estimated_minutes)).catch(() => setEta(null));
    }, 400);
    return () => clearTimeout(t);
  }, [cart, biz?.slug]);

  if (error) return <div className="p-16 text-center text-red-600">{error}</div>;
  if (!biz) return <Spinner />;

  const isPerson = user?.user_type === "person";
  const groups: Record<string, any[]> = {};
  (biz.catalog || []).forEach((i: any) => { (groups[i.kind] ||= []).push(i); });

  const placeOrder = async () => {
    const items = Object.entries(cart).filter(([, q]) => q > 0).map(([id, qty]) => ({ catalog_item_id: id, qty }));
    if (!items.length) return;
    if (!isPerson) { alert("Please sign in as a customer to order."); return; }
    setPaying(true); setOrderMsg("");
    try {
      const res = await api("/api/people/orders", {
        method: "POST",
        body: JSON.stringify({ business_id: biz.id, items, table_code: tableCode || null, guests, payment_method: payMethod }),
      });
      // Cash orders: booked now, staff confirms "cash received" -> kitchen.
      if (payMethod === "cash" || res.payment?.method === "cash") {
        setCart({});
        setOrderMsg(`Order ${res.order.order_number} booked! Pay ₹${res.order.total_amount} in cash ${tableInfo ? `at ${tableInfo.table.label}` : "on pickup"} — the business will confirm and start preparing.`);
        loadTable();
        return;
      }
      // UPI direct-pay: show QR + intent; customer pays in their UPI app,
      // then taps "I've paid" — owner confirms receipt in real time.
      if (res.upi) {
        setUpiInfo({ order: res.order, ...res.upi });
        setCart({});
        setOrderMsg(`Order ${res.order.order_number} created — pay via UPI to send it to the kitchen.`);
        loadTable();
        return;
      }
      // Payment-first flow: verify payment to release order to the kitchen.
      await api("/api/payments/verify", {
        method: "POST",
        body: JSON.stringify({
          razorpay_order_id: res.payment.razorpay_order_id,
          razorpay_payment_id: `pay_test_${Date.now()}`,
          razorpay_signature: "test_signature_for_local_development",
        }),
      });
      setCart({});
      setOrderMsg(`Order ${res.order.order_number} paid & sent to the kitchen${tableInfo ? ` for ${tableInfo.table.label}` : ""}!`);
      loadTable();
    } catch (err: any) {
      setOrderMsg(err.message || "Order failed");
    } finally { setPaying(false); }
  };

  const claimPaid = async () => {
    if (!upiInfo) return;
    try {
      await api(`/api/people/orders/${upiInfo.order.id}/claim-paid`, { method: "POST" });
      setClaimed(true);
      setOrderMsg(`Payment marked as sent for ${upiInfo.order.order_number}. The business will confirm receipt shortly.`);
    } catch (err: any) { setOrderMsg(err.message); }
  };

  const markServed = async () => {
    try {
      const r = await api(`/api/people/tables/${tableCode}/serve`, { method: "POST" });
      setOrderMsg(`Order ${r.order_number} marked as served. Table is free for the next order.`);
      loadTable();
    } catch (err: any) { setOrderMsg(err.message); }
  };

  const placeBooking = async () => {
    if (!bookingAt) return;
    await api("/api/people/bookings", { method: "POST", body: JSON.stringify({
      business_id: biz.id, catalog_item_id: bookingItem?.id || null,
      start_at: new Date(bookingAt).toISOString(), guests: 1,
    })});
    setBookingItem(null); alert("Booking requested!");
  };

  const submitReview = async () => {
    if (!isPerson) { alert("Please sign in as a customer to review."); return; }
    await api("/api/people/reviews", { method: "POST", body: JSON.stringify({ business_id: biz.id, ...review }) });
    setReview({ rating: 5, title: "", body: "" }); load();
  };

  const theme = themeFor(biz.category?.slug);

  return (
    <div className="min-h-screen bg-slate-50 pb-20 md:pb-0">
      <header className="border-b bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link to="/discover" className="flex items-center gap-2 text-sm text-slate-600"><ArrowLeft size={16} /> Discover</Link>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${theme.chip}`}>{biz.category?.name}</span>
          <ThemeToggle />
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-6 py-8">
        {/* Hero */}
        <div className="card relative overflow-hidden">
          <div className={`h-44 bg-gradient-to-br ${theme.gradient} flex items-center justify-center`}>
            {biz.cover_url ? <img src={assetUrl(biz.cover_url)} className="h-full w-full object-cover" alt="" /> : <span className="text-7xl drop-shadow-lg">{theme.emoji}</span>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              {biz.logo_url && <img src={assetUrl(biz.logo_url)} className="h-16 w-16 rounded-full object-cover" alt="" />}
              <div>
                <h1 className="text-2xl font-bold">{biz.name} {biz.is_verified && <Badge color="blue">Verified</Badge>}</h1>
                {isPerson && (
                  <button onClick={toggleFav} className="ml-2 align-middle" title="Save to favorites">
                    <Heart size={22} className={fav ? "fill-red-500 text-red-500" : "text-slate-300"} />
                  </button>
                )}
                <button onClick={() => setShowQr(!showQr)} className="ml-2 align-middle text-slate-400 hover:text-brand-600" title="Business QR code">
                  <QrCode size={22} />
                </button>
                {showQr && (
                  <div className="card animate-pop absolute right-4 top-20 z-20 p-4 text-center shadow-xl">
                    <img src={bizQrImg(biz.slug)} alt="Business QR" className="h-40 w-40" />
                    <p className="mt-2 text-xs text-slate-500">Scan to open {biz.name}</p>
                    <button className="btn-secondary mt-2 !px-3 !py-1 text-xs" onClick={() => navigator.clipboard?.writeText(`${location.origin}/business/${biz.slug}`)}>Copy link</button>
                  </div>
                )}
                <p className="text-sm text-brand-600">{biz.category?.name} · {biz.tagline}</p>
                <p className="mt-1 flex flex-wrap gap-3 text-sm text-slate-500">
                  {biz.rating_avg && <span className="flex items-center gap-1"><Star size={14} className="fill-amber-400 text-amber-400" />{biz.rating_avg} ({biz.review_count})</span>}
                  <span className="flex items-center gap-1"><MapPin size={14} />{biz.city}{biz.address ? `, ${biz.address}` : ""}</span>
                  {biz.phone && <span className="flex items-center gap-1"><Phone size={14} />{biz.phone}</span>}
                  {biz.latitude && biz.longitude && (
                    <a className="flex items-center gap-1 text-brand-600 hover:underline"
                      href={`https://www.google.com/maps/dir/?api=1&destination=${biz.latitude},${biz.longitude}`} target="_blank" rel="noreferrer">
                      <Navigation size={14} /> Directions
                    </a>
                  )}
                </p>
              </div>
            </div>
          </div>
          {biz.description && <p className="px-6 pb-6 text-sm text-slate-600">{biz.description}</p>}
        </div>

        {/* QR table banner */}
        {tableCode && tableInfo && (
          <div className={`card mt-6 flex flex-wrap items-center justify-between gap-3 border-l-4 p-4 ${tableInfo.is_free ? "border-emerald-500" : "border-amber-500"}`}>
            <div>
              <p className="font-semibold">{tableInfo.table.label} {tableInfo.table.section && <span className="text-sm text-slate-500">· {tableInfo.table.section}</span>}</p>
              <p className="text-sm text-slate-500">
                {tableInfo.is_free ? `Free — ${tableInfo.table.seats} seats. Order below & pay to send to the kitchen.`
                  : `${tableInfo.open_orders.length} open order(s): ${tableInfo.open_orders.map((o: any) => `${o.order_number}${o.guests ? ` (${o.guests} guests)` : ""} — ${o.status}${o.payment_method === "cash" ? " · cash" : ""}`).join(", ")}`}
              </p>
            </div>
            {!tableInfo.is_free && tableInfo.open_orders.some((o: any) => o.status === "ready") && (
              isStaff ? (
                <button className="btn-primary" onClick={markServed}>✓ Order served — close table</button>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Staff member? Sign in to the business portal to mark orders served.
                </p>
              )
            )}
          </div>
        )}
        {orderMsg && <div className="card mt-4 border-l-4 border-brand-500 bg-brand-50 p-4 text-sm text-brand-900 dark:bg-brand-900/20 dark:text-brand-200">{orderMsg}</div>}

        {/* UPI direct payment panel */}
        {upiInfo && (
          <div className="card animate-pop mt-4 max-w-md border-2 border-emerald-300 p-5">
            <h3 className="font-semibold">Pay {upiInfo.order.order_number} — ₹{upiInfo.order.total_amount}</h3>
            <p className="mt-1 text-sm text-slate-500">Scan with any UPI app (GPay/PhonePe/Paytm) or tap to pay:</p>
            <div className="mt-3 flex items-center gap-4">
              <img src={`${apiBase}${upiInfo.qr_url}`} alt="UPI QR" className="h-40 w-40 rounded-lg border" />
              <div className="space-y-2">
                <p className="text-sm"><span className="text-slate-500">Pay to:</span> <b>{upiInfo.payee_name}</b></p>
                <p className="text-sm"><span className="text-slate-500">UPI ID:</span> <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{upiInfo.vpa}</code></p>
                <a className="btn-primary inline-block !py-2 text-sm" href={upiInfo.intent_url}>Open UPI app to pay</a>
              </div>
            </div>
            {!claimed ? (
              <button className="btn-secondary mt-4 w-full" onClick={claimPaid}>I've paid — notify {biz.name}</button>
            ) : (
              <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-center text-sm font-medium text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-300">
                ✓ Payment sent — waiting for the business to confirm. Your order tracker will update live.
              </p>
            )}
          </div>
        )}

        {/* Catalog by kind */}
        {Object.entries(groups).map(([kind, items]) => (
          <section key={kind} className="mt-8">
            <h2 className="mb-3 text-lg font-semibold capitalize">{kind.replace("_", " ")}s</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((i: any) => (
                <div key={i.id} className="card p-4">
                  <div className="flex h-28 items-center justify-center rounded-lg bg-slate-100 text-3xl dark:bg-slate-700">
                    {i.image_url ? <img src={assetUrl(i.image_url)} className="h-full w-full rounded-lg object-cover" alt="" /> : "🛍️"}
                  </div>
                  <h3 className="mt-2 font-medium">{i.name}</h3>
                  <p className="text-sm text-slate-500">₹{i.price}
                    {i.stock != null && (
                      <span className={`ml-2 rounded-full px-2 py-0.5 text-xs ${i.stock === 0 ? "bg-red-100 text-red-700" : i.stock <= 5 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                        {i.stock === 0 ? "Out of stock" : i.stock <= 5 ? `Only ${i.stock} left` : "In stock"}
                      </span>
                    )}
                  </p>
                  {i.description && <p className="mt-1 line-clamp-2 text-xs text-slate-400">{i.description}</p>}
                  <div className="mt-3 flex gap-2">
                    {["product", "menu_item", "room"].includes(kind) && i.stock !== 0 && (
                      <div className="flex items-center gap-2">
                        <button className="btn-secondary !px-2" onClick={() => setCart({ ...cart, [i.id]: Math.max(0, (cart[i.id] || 0) - 1) })}>−</button>
                        <span className="w-6 text-center text-sm">{cart[i.id] || 0}</span>
                        <button className="btn-secondary !px-2" disabled={i.stock != null && (cart[i.id] || 0) >= i.stock} onClick={() => setCart({ ...cart, [i.id]: (cart[i.id] || 0) + 1 })}>+</button>
                      </div>
                    )}
                    {["service", "room", "membership", "course"].includes(kind) && (
                      <button className="btn-primary !py-1 text-xs" onClick={() => setBookingItem(i)}>Book</button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}

        {Object.keys(cart).some((k) => cart[k] > 0) && (
          <div className="card sticky bottom-20 z-30 mt-8 p-4 md:bottom-4">
            {/* Guests + payment method */}
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-sm">
                <span className="text-slate-500 dark:text-slate-400">Guests:</span>
                <button className="btn-secondary !px-2.5 !py-1" onClick={() => setGuests(Math.max(1, guests - 1))}>−</button>
                <span className="w-6 text-center font-semibold">{guests}</span>
                <button className="btn-secondary !px-2.5 !py-1" onClick={() => setGuests(Math.min(20, guests + 1))}>+</button>
              </div>
              <div className="flex overflow-hidden rounded-lg border border-slate-200 text-xs dark:border-slate-700">
                {([["online", "Pay online (UPI)"], ["cash", "Pay cash"]] as const).map(([m, l]) => (
                  <button key={m} onClick={() => setPayMethod(m)}
                    className={`px-3 py-1.5 font-medium ${payMethod === m ? "bg-brand-600 text-white" : "bg-white text-slate-600 dark:bg-slate-800 dark:text-slate-300"}`}>{l}</button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between">
              <span>
                {Object.values(cart).reduce((a, b) => a + b, 0)} items · ₹{biz.catalog.filter((i: any) => cart[i.id]).reduce((s: number, i: any) => s + i.price * (cart[i.id] || 0), 0)}
                {eta !== null && <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">~{eta} min</span>}
              </span>
              <button className="btn-primary" onClick={placeOrder} disabled={!isPerson || paying}>
                {paying ? "Processing…" : isPerson
                  ? `${payMethod === "cash" ? "Book order" : "Pay & send order"}${tableInfo ? ` · ${tableInfo.table.label}` : ""}`
                  : "Sign in to order"}
              </button>
            </div>
          </div>
        )}

        {/* Booking modal-ish */}
        {bookingItem && (
          <div className="card mt-6 max-w-md p-5">
            <h3 className="font-semibold">Book: {bookingItem.name}</h3>
            <div className="mt-3 space-y-3">
              <Field label="Date & time"><input className="input" type="datetime-local" value={bookingAt} onChange={(e) => setBookingAt(e.target.value)} /></Field>
              <div className="flex gap-2">
                <button className="btn-primary" onClick={placeBooking} disabled={!isPerson}>{isPerson ? "Confirm booking" : "Sign in to book"}</button>
                <button className="btn-secondary" onClick={() => setBookingItem(null)}>Cancel</button>
              </div>
            </div>
          </div>
        )}

        {/* Reviews */}
        <section className="mt-10">
          <h2 className="mb-3 text-lg font-semibold">Reviews</h2>
          {isPerson && (
            <div className="card mb-4 space-y-3 p-4">
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} onClick={() => setReview({ ...review, rating: n })} className={n <= review.rating ? "text-amber-400" : "text-slate-300"}><Star size={22} className="fill-current" /></button>
                ))}
              </div>
              <input className="input" placeholder="Title" value={review.title} onChange={(e) => setReview({ ...review, title: e.target.value })} />
              <textarea className="input" rows={2} placeholder="Your review" value={review.body} onChange={(e) => setReview({ ...review, body: e.target.value })} />
              <button className="btn-primary" onClick={submitReview}>Submit review</button>
            </div>
          )}
          <div className="space-y-3">
            {(biz.reviews || []).map((r: any) => (
              <div key={r.id} className="card p-4">
                <p className="font-medium">{"★".repeat(r.rating)} {r.title}</p>
                <p className="text-sm text-slate-600">{r.body}</p>
                {r.ai_reply && <p className="mt-2 rounded bg-brand-50 p-2 text-sm text-brand-800">Response: {r.ai_reply}</p>}
              </div>
            ))}
            {(biz.reviews || []).length === 0 && <p className="text-sm text-slate-500">No reviews yet.</p>}
          </div>
        </section>
      </div>
      <MobileTabBar />
      <AiChat slug={biz.slug} />
    </div>
  );
}
