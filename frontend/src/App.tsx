import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./lib/auth";
import DashboardLayout from "./layouts/DashboardLayout";
import {
  LayoutDashboard, Building2, Tags, CreditCard, Users, Wallet,
  Package, ShoppingCart, CalendarCheck, QrCode, Star, Settings,
} from "lucide-react";

import Landing from "./pages/Landing";
import Login from "./pages/Login";
import RegisterBusiness from "./pages/RegisterBusiness";
import RegisterPerson from "./pages/RegisterPerson";
import RegisterCompany from "./pages/RegisterCompany";
import CompanyDashboard from "./pages/company/CompanyDashboard";
import CompanyManage from "./pages/company/CompanyManage";
import CompanyEmployee from "./pages/company/CompanyEmployee";
import BusinessDashboard from "./pages/business/BusinessDashboard";
import BusinessManage from "./pages/business/BusinessManage";
import EmployeeDashboard from "./pages/business/EmployeeDashboard";
import Discover from "./pages/people/Discover";
import PublicBusiness from "./pages/people/PublicBusiness";
import Account from "./pages/people/Account";
import QrRedirect from "./pages/people/QrRedirect";

const COMPANY_NAV = [
  { to: "/company", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/company/manage", label: "Manage", icon: Settings },
];
const BUSINESS_NAV = [
  { to: "/business", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/business/manage", label: "Manage", icon: Settings },
];

function RequireAuth({ children, allow }: { children: React.ReactNode; allow?: string[] }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-screen items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-4 border-brand-600 border-t-transparent" /></div>;
  if (!user) return <Navigate to="/login" replace />;
  if (allow && !allow.includes(user.user_type) && !user.is_super_admin) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/login/admin" element={<Login lockedPortal="admin" />} />
          <Route path="/login/business" element={<Login lockedPortal="business" />} />
          <Route path="/login/customer" element={<Login lockedPortal="customer" />} />
          <Route path="/register-business" element={<RegisterBusiness />} />
          <Route path="/register" element={<RegisterPerson />} />
          <Route path="/register/company" element={<RegisterCompany />} />
          <Route path="/register/admin" element={<RegisterCompany />} />

          {/* People app — public browsing */}
          <Route path="/discover" element={<Discover />} />
          <Route path="/business/:slug" element={<PublicBusiness />} />
          <Route path="/qr/:code" element={<QrRedirect />} />
          <Route path="/account" element={<Account />} />

          {/* Company portal */}
          <Route path="/company" element={<RequireAuth allow={["company_admin", "company_employee"]}><DashboardLayout title="Company Admin" portal="Platform" nav={COMPANY_NAV} /></RequireAuth>}>
            <Route index element={<CompanyDashboard />} />
            <Route path="manage" element={<CompanyManage />} />
          </Route>
          <Route path="/company/employee" element={<RequireAuth allow={["company_employee", "company_admin"]}><CompanyEmployee /></RequireAuth>} />

          {/* Customer app — business owner */}
          <Route path="/business" element={<RequireAuth allow={["business_owner", "business_employee"]}><DashboardLayout title="Business Portal" portal="Your business" nav={BUSINESS_NAV} /></RequireAuth>}>
            <Route index element={<BusinessDashboard />} />
            <Route path="manage" element={<BusinessManage />} />
          </Route>
          <Route path="/business/employee" element={<RequireAuth allow={["business_employee", "business_owner"]}><EmployeeDashboard /></RequireAuth>} />

          {/* Catch-all: unknown URLs go home instead of a blank page */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

