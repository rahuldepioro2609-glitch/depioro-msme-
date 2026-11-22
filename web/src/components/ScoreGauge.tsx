/**
 * Half-circle score meter (0-100). Thin band underneath shows the Poor / Average / Good zones;
 * the thick arc fills up to the score. The label is always written out, never colour alone.
 */
const BANDS = [
  { from: 0, to: 50, color: "#fca5a5" }, // poor
  { from: 50, to: 75, color: "#fcd34d" }, // average
  { from: 75, to: 100, color: "#6ee7b7" }, // good
];

const R = 80;
const CX = 100;
const CY = 96;
const point = (v: number, r = R) => {
  const a = Math.PI * (1 - v / 100); // 0 → left, 100 → right
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
};
const arc = (from: number, to: number, r = R) => {
  const [x1, y1] = point(from, r);
  const [x2, y2] = point(to, r);
  return `M ${x1} ${y1} A ${r} ${r} 0 0 1 ${x2} ${y2}`;
};

export function scoreLabel(score: number) {
  return score >= 75 ? "Good" : score >= 50 ? "Average" : "Poor";
}

export function ScoreGauge({ score, size = 220, dark }: { score: number; size?: number; dark?: boolean }) {
  const s = Math.max(0, Math.min(100, score));
  const [mx, my] = point(s);
  const label = scoreLabel(s);
  return (
    <svg viewBox="0 0 200 118" style={{ width: "100%", maxWidth: size, height: "auto" }} role="img" aria-label={`Google score ${s} out of 100, ${label}`}>
      {BANDS.map((b) => (
        <path key={b.from} d={arc(b.from + 0.8, b.to - 0.8, R + 14)} fill="none" stroke={b.color} strokeWidth="4" strokeLinecap="round" />
      ))}
      <path d={arc(0, 100)} fill="none" stroke={dark ? "rgba(255,255,255,0.14)" : "#e8eeeb"} strokeWidth="14" strokeLinecap="round" />
      {s > 0 && <path d={arc(0, s)} fill="none" stroke="url(#depioro-gauge)" strokeWidth="14" strokeLinecap="round" />}
      <circle cx={mx} cy={my} r="9" fill={dark ? "#041d15" : "#fff"} stroke="#059669" strokeWidth="4" />
      <defs>
        <linearGradient id="depioro-gauge" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#2dd4bf" />
        </linearGradient>
      </defs>
      <text x={CX} y={CY - 18} textAnchor="middle" fontSize="34" fontWeight="800" fill={dark ? "#fff" : "#0e1a15"}>
        {s}
        <tspan fontSize="16" fontWeight="700">
          %
        </tspan>
      </text>
      <text x={CX} y={CY + 2} textAnchor="middle" fontSize="10" fill={dark ? "rgba(255,255,255,0.7)" : "#64748b"}>
        out of 100
      </text>
      <text x={CX - R - 7} y={CY + 18} textAnchor="middle" fontSize="9" fill={dark ? "rgba(255,255,255,0.6)" : "#94a3b8"}>
        0
      </text>
      <text x={CX + R + 7} y={CY + 18} textAnchor="middle" fontSize="9" fill={dark ? "rgba(255,255,255,0.6)" : "#94a3b8"}>
        100
      </text>
    </svg>
  );
}
