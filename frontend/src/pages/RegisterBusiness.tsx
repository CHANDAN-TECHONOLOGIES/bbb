import { FormEvent, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../lib/api";
import { Field } from "../components/ui";

export default function RegisterBusiness() {
  const navigate = useNavigate();
  const [categories, setCategories] = useState<any[]>([]);
  const [form, setForm] = useState({ business_name: "", category_slug: "", owner_name: "", email: "", password: "", phone: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<any[]>("/api/company/categories").then(setCategories).catch(() => {});
  }, []);

  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const res = await fetch(`${import.meta.env.VITE_API_URL || ""}/api/business/register`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Registration failed");
      localStorage.setItem("token", data.access_token);
      navigate("/business");
    } catch (err: any) {
      setError(err.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="card w-full max-w-lg p-8">
        <h1 className="text-2xl font-bold">Register your business</h1>
        <p className="mt-1 text-sm text-slate-500">Start your free trial. Our team reviews new businesses before activation.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Business name"><input className="input" required value={form.business_name} onChange={set("business_name")} /></Field>
          <Field label="Category">
            <select className="input" required value={form.category_slug} onChange={set("category_slug")}>
              <option value="">Select…</option>
              {categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Your name"><input className="input" required value={form.owner_name} onChange={set("owner_name")} /></Field>
            <Field label="Mobile number"><input className="input" type="tel" inputMode="tel" autoComplete="tel" required minLength={8} maxLength={20} placeholder="+91 98765 43210" value={form.phone} onChange={set("phone")} /></Field>
          </div>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set("email")} /></Field>
          <Field label="Password (min 8 chars)"><input className="input" type="password" required minLength={8} value={form.password} onChange={set("password")} /></Field>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? "Registering…" : "Register & start trial"}</button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">
          Already have an account? <Link to="/login/business" className="text-brand-600 hover:underline">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
