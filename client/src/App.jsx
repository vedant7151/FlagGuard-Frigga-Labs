import { Flag } from "lucide-react";
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes } from "react-router-dom";
import AuditTimeline from "./pages/AuditTimeline.jsx";
import ControlOverview from "./pages/ControlOverview.jsx";
import Simulator from "./pages/Simulator.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-4 md:px-10">
          <Link className="flex items-center gap-2 text-xl font-bold tracking-tight" to="/simulator">
            <Flag className="rounded-lg bg-indigo-600 p-2 text-white" size={36} /> FlagGuard
          </Link>
          <span className="text-sm text-slate-600 sm:order-last">ShopFlow Storefront</span>
          <nav className="flex flex-wrap gap-4 text-sm font-semibold text-slate-600 [&_a.active]:text-indigo-700">
            <NavLink to="/simulator">Preview as User</NavLink>
            <NavLink to="/overview">Control overview</NavLink>
            <NavLink to="/audit">Audit timeline</NavLink>
          </nav>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Navigate to="/simulator" replace />} />
        <Route path="/simulator" element={<Simulator />} />
        <Route path="/audit" element={<AuditTimeline />} />
        <Route path="/overview" element={<ControlOverview />} />
      </Routes>
    </BrowserRouter>
  );
}
