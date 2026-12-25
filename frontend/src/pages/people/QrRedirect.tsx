import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api";

export default function QrRedirect() {
  const { code } = useParams();
  const navigate = useNavigate();
  useEffect(() => {
    api(`/api/people/qr/${code}`)
      .then((r: any) => navigate(r.redirect, { replace: true }))
      .catch(() => navigate("/discover", { replace: true }));
  }, [code]);
  return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="text-slate-500">Resolving QR code…</p>
    </div>
  );
}
