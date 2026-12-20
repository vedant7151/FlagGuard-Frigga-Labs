import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export default function TrafficPlots({ windows }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {[["errorPercent", "Error rate", "%"], ["p95LatencyMs", "p95 latency", " ms"]].map(([field, label, unit]) => (
        <div key={field} className="min-w-0">
          <h3 className="mb-3 text-sm font-semibold">{label}</h3>
          <ResponsiveContainer width="100%" height={245}>
            <LineChart data={windows} margin={{ right: 20 }}>
              <CartesianGrid vertical={false} stroke="var(--line)" />
              <XAxis dataKey="windowEnd" tickFormatter={(value) => new Date(value).toLocaleTimeString()} fontSize={12} stroke="var(--muted)" minTickGap={35} />
              <YAxis unit={unit} fontSize={12} stroke="var(--muted)" />
              <Tooltip contentStyle={{ background: "var(--surface)", borderColor: "var(--line)" }} labelFormatter={(value) => new Date(value).toLocaleString()} />
              <Legend />
              <Line name="Control" dataKey={"control." + field} unit={unit} stroke="var(--mint)" strokeWidth={2} isAnimationActive={false} />
              <Line name="Treatment" dataKey={"treatment." + field} unit={unit} stroke="#bea8ff" strokeDasharray="5 3" strokeWidth={2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ))}
    </div>
  );
}
