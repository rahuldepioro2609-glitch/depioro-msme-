import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import { useAuth } from "./lib/auth";
import { AiPage } from "./pages/ai/AiPage";
import { AutomationPage } from "./pages/Automation";
import { CustomerDetailPage } from "./pages/CustomerDetail";
import { DashboardPage } from "./pages/Dashboard";
import { InvoiceNewPage } from "./pages/InvoiceNew";
import { InvoicesPage } from "./pages/Invoices";
import { InvoiceViewPage } from "./pages/InvoiceView";
import { KhataPage } from "./pages/Khata";
import { LoginPage } from "./pages/Login";
import { MarketingPage } from "./pages/Marketing";
import { OnboardingPage } from "./pages/Onboarding";
import { OrdersPage } from "./pages/Orders";
import { ProductsPage } from "./pages/Products";
import { ReportsPage } from "./pages/Reports";
import { SettingsPage } from "./pages/Settings";
import { StorePage } from "./pages/Store";
import { PublicInvoicePage } from "./pages/public/PublicInvoice";
import { PublicPayPage } from "./pages/public/PublicPay";
import { PublicStorePage } from "./pages/public/PublicStore";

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
    <Routes>
      {/* public pages for customers */}
      <Route path="/s/:slug" element={<PublicStorePage />} />
      <Route path="/i/:publicId" element={<PublicInvoicePage />} />
      <Route path="/p/:publicId" element={<PublicPayPage />} />

      <Route path="/login" element={!ready ? <Spinner className="min-h-screen" /> : user ? <Navigate to={business ? "/" : "/onboarding"} replace /> : <LoginPage />} />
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
        <Route index element={<DashboardPage />} />
        <Route path="khata" element={<KhataPage />} />
        <Route path="khata/:id" element={<CustomerDetailPage />} />
        <Route path="bills" element={<InvoicesPage />} />
        <Route path="bills/new" element={<InvoiceNewPage />} />
        <Route path="bills/:id" element={<InvoiceViewPage />} />
        <Route path="products" element={<ProductsPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="store" element={<StorePage />} />
        <Route path="marketing" element={<MarketingPage />} />
        <Route path="automation" element={<AutomationPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="ai" element={<AiPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
