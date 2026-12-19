import { Flag } from "lucide-react";
import { BrowserRouter, Link, Navigate, Route, Routes } from "react-router-dom";
import Simulator from "./pages/Simulator.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 md:px-10">
          <Link className="flex items-center gap-2 text-xl font-bold tracking-tight" to="/simulator">
            <Flag className="rounded-lg bg-indigo-600 p-2 text-white" size={36} /> FlagGuard
          </Link>
          <span className="text-sm text-slate-600">ShopFlow Storefront</span>
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Navigate to="/simulator" replace />} />
        <Route path="/simulator" element={<Simulator />} />
      </Routes>
    </BrowserRouter>
  );
}
