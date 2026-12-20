import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Layout } from "./components/Layout";
import { OfflineBanner } from "./components/OfflineBanner";
import { PwaInstallBanner } from "./components/PwaInstallBanner";
import { Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";
import { BUSINESS_TOOLS } from "./lib/features";

const AiPage = lazy(() => import("./pages/ai/AiPage").then((m) => ({ default: m.AiPage })));
const CustomersPage = lazy(() => import("./pages/Customers").then((m) => ({ default: m.CustomersPage })));
const LoginPage = lazy(() => import("./pages/Login").then((m) => ({ default: m.LoginPage })));
const MarketingPage = lazy(() => import("./pages/Marketing").then((m) => ({ default: m.MarketingPage })));
const OnboardingPage = lazy(() => import("./pages/Onboarding").then((m) => ({ default: m.OnboardingPage })));

const AdminPage = lazy(() => import("./pages/Admin").then((m) => ({ default: m.AdminPage })));
const AgencyPage = lazy(() => import("./pages/Agency").then((m) => ({ default: m.AgencyPage })));
const BillingPage = lazy(() => import("./pages/Billing").then((m) => ({ default: m.BillingPage })));
const AutomationPage = lazy(() => import("./pages/Automation").then((m) => ({ default: m.AutomationPage })));
const CustomerDetailPage = lazy(() => import("./pages/CustomerDetail").then((m) => ({ default: m.CustomerDetailPage })));
const DashboardPage = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.DashboardPage })));
const InvoiceNewPage = lazy(() => import("./pages/InvoiceNew").then((m) => ({ default: m.InvoiceNewPage })));
const InvoicesPage = lazy(() => import("./pages/Invoices").then((m) => ({ default: m.InvoicesPage })));
const InvoiceViewPage = lazy(() => import("./pages/InvoiceView").then((m) => ({ default: m.InvoiceViewPage })));
const KhataPage = lazy(() => import("./pages/Khata").then((m) => ({ default: m.KhataPage })));
const OrdersPage = lazy(() => import("./pages/Orders").then((m) => ({ default: m.OrdersPage })));
const ProductsPage = lazy(() => import("./pages/Products").then((m) => ({ default: m.ProductsPage })));
const ReportsPage = lazy(() => import("./pages/Reports").then((m) => ({ default: m.ReportsPage })));
const SettingsPage = lazy(() => import("./pages/Settings").then((m) => ({ default: m.SettingsPage })));
const StorePage = lazy(() => import("./pages/Store").then((m) => ({ default: m.StorePage })));
const SupportPage = lazy(() => import("./pages/Support").then((m) => ({ default: m.SupportPage })));
const AcceptInvitePage = lazy(() => import("./pages/AcceptInvite").then((m) => ({ default: m.AcceptInvitePage })));
const PublicInvoicePage = lazy(() => import("./pages/public/PublicInvoice").then((m) => ({ default: m.PublicInvoicePage })));
const PublicPayPage = lazy(() => import("./pages/public/PublicPay").then((m) => ({ default: m.PublicPayPage })));
const PublicReviewFunnelPage = lazy(() => import("./pages/public/PublicReviewFunnel").then((m) => ({ default: m.PublicReviewFunnelPage })));
const PublicStorePage = lazy(() => import("./pages/public/PublicStore").then((m) => ({ default: m.PublicStorePage })));
const PublicClientPortalPage = lazy(() => import("./pages/PublicClientPortal").then((m) => ({ default: m.PublicClientPortalPage })));
const PublicProspectAuditPage = lazy(() => import("./pages/PublicProspectAudit").then((m) => ({ default: m.PublicProspectAuditPage })));
const LandingPage = lazy(() => import("./pages/Landing").then((m) => ({ default: m.LandingPage })));

function Protected({ children }: { children: React.ReactNode }) {
  const { ready, user, business } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner className="min-h-screen" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!business) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}

export function App() {
  const { ready, user, business } = useAuth();
  return (
    <ErrorBoundary>
      <OfflineBanner />
      <PwaInstallBanner />
      <Suspense fallback={<Spinner className="min-h-screen" />}>
        <Routes>
      {/* public pages for customers & team invites */}
      <Route path="/welcome" element={<LandingPage />} />
      <Route path="/tour" element={<LandingPage />} />
      <Route path="/s/:slug" element={<PublicStorePage />} />
      <Route path="/i/:publicId" element={<PublicInvoicePage />} />
      <Route path="/p/:publicId" element={<PublicPayPage />} />
      <Route path="/r/:slug" element={<PublicReviewFunnelPage />} />
      <Route path="/portal/:slug" element={<PublicClientPortalPage />} />
      <Route path="/audit/:slug" element={<PublicProspectAuditPage />} />
      <Route path="/invite/:token" element={<AcceptInvitePage />} />

      <Route
        path="/login"
        element={
          !ready ? (
            <Spinner className="min-h-screen" />
          ) : user ? (
            (() => {
              const rt = new URLSearchParams(window.location.search).get("returnTo");
              const safe = rt && rt.startsWith("/") && !rt.startsWith("//") ? rt : null;
              return <Navigate to={safe ?? (business ? "/" : "/onboarding")} replace />;
            })()
          ) : (
            <LoginPage />
          )
        }
      />
      {/* Depioro team only; the server checks the number on every request */}
      <Route path="/admin" element={!ready ? <Spinner className="min-h-screen" /> : !user ? <Navigate to="/login" replace /> : user.isAdmin ? <AdminPage /> : <Navigate to="/" replace />} />
      <Route
        path="/onboarding"
        element={!ready ? <Spinner className="min-h-screen" /> : !user ? <Navigate to="/login" replace /> : business ? <Navigate to="/" replace /> : <OnboardingPage />}
      />

      <Route
        element={
          <Protected>
            <Layout />
          </Protected>
        }
      >
        <Route index element={<AiPage />} />
        <Route path="ai" element={<AiPage />} />
        <Route path="marketing" element={<MarketingPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route path="store" element={<StorePage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="agency" element={<AgencyPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="support" element={<SupportPage />} />
        {BUSINESS_TOOLS && (
          <>
            <Route path="dashboard" element={<DashboardPage />} />
            <Route path="khata" element={<KhataPage />} />
            <Route path="khata/:id" element={<CustomerDetailPage />} />
            <Route path="bills" element={<InvoicesPage />} />
            <Route path="bills/new" element={<InvoiceNewPage />} />
            <Route path="bills/:id" element={<InvoiceViewPage />} />
            <Route path="automation" element={<AutomationPage />} />
            <Route path="reports" element={<ReportsPage />} />
          </>
        )}
      </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  );
}
