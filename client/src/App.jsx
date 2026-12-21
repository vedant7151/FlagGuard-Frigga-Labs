import { Flag, ScanEye, LayoutDashboard, Activity, History, Store } from "lucide-react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes } from "react-router-dom";
import { Analytics } from "@vercel/analytics/react";
import AuditTimeline from "./pages/AuditTimeline.jsx";
import ControlOverview from "./pages/ControlOverview.jsx";
import FlagDetail from "./pages/FlagDetail.jsx";
import LiveTraffic from "./pages/LiveTraffic.jsx";
import Simulator from "./pages/Simulator.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <a className="skip" href="#workspace">Skip to content</a>
      <header className="mast">
        <div className="shell">
          <Link className="brand" to="/simulator">
            <Flag aria-hidden="true" size={34} fill="currentColor" /> FlagGuard
          </Link>
          <nav aria-label="Workspace">
            <NavLink to="/simulator"><ScanEye />Preview as User</NavLink>
            <NavLink to="/overview"><LayoutDashboard />Control overview</NavLink>
            <NavLink to="/traffic"><Activity />Live traffic</NavLink>
            <NavLink to="/audit"><History />Audit timeline</NavLink>
          </nav>
          <span className="store"><Store size={17} />ShopFlow Storefront</span>
        </div>
      </header>
      <div id="workspace" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Navigate to="/simulator" replace />} />
          <Route path="/simulator" element={<Simulator />} />
          <Route path="/audit" element={<AuditTimeline />} />
          <Route path="/overview" element={<ControlOverview />} />
          <Route path="/traffic" element={<LiveTraffic />} />
          <Route path="/flags/:key" element={<FlagDetail />} />
        </Routes>
      </div>
      <Analytics />
    </BrowserRouter>
  );
}
