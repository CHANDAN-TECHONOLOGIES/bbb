import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Field } from "../components/ui";
import { ArrowRight } from "lucide-react";

export default function RegisterPerson() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ full_name: "", email: "", password: "", phone: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await register({ ...form, user_type: "person" });
      navigate("/discover");
    } catch (err: any) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 to-slate-100 px-4">
      <div className="card w-full max-w-md p-8">
        <h1 className="text-2xl font-bold">Create customer account</h1>
        <p className="mt-1 text-sm text-slate-500">Order, book, review and save your favourite businesses.</p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Full name"><input className="input" required value={form.full_name} onChange={set("full_name")} /></Field>
          <Field label="Email"><input className="input" type="email" required value={form.email} onChange={set("email")} /></Field>
          <Field label="Mobile number"><input className="input" type="tel" inputMode="tel" autoComplete="tel" required minLength={8} maxLength={20} placeholder="+91 98765 43210" value={form.phone} onChange={set("phone")} /></Field>
          <Field label="Password (min 8 chars)"><input className="input" type="password" required minLength={8} value={form.password} onChange={set("password")} /></Field>
          {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</p>}
          <button className="btn-primary w-full !py-2.5" disabled={busy}>{busy ? "Creating…" : <>Create account <ArrowRight size={16} /></>}</button>
        </form>
        <p className="mt-4 text-center text-sm text-slate-500">Have an account? <Link to="/login/customer" className="text-brand-600 hover:underline">Sign in</Link></p>
      </div>
    </div>
  );
}
