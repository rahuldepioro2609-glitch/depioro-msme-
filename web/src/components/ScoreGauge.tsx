import { tr } from "../lib/i18n";

/**
 * Half-circle score meter (0-100) in four zones: Poor, Needs work, Average, Good.
 * A ring marker sits on the score. The zone name is always written out, never colour alone.
 */
export const ZONES = [
  { from: 0, to: 25, color: "#ef4444", soft: "#fee2e2", ink: "#b91c1c", label: tr("Poor") },
  { from: 25, to: 50, color: "#f97316", soft: "#ffedd5", ink: "#c2410c", label: tr("Needs work") },
  { from: 50, to: 75, color: "#eab308", soft: "#fef9c3", ink: "#854d0e", label: tr("Average") },
  { from: 75, to: 100, color: "#16a34a", soft: "#dcfce7", ink: "#15803d", label: tr("Good") },
];

export const zoneOf = (score: number) => ZONES.find((z) => score < z.to) ?? ZONES[ZONES.length - 1];
export const scoreLabel = (score: number) => zoneOf(score).label;

const R = 80;
const CX = 100;
const CY = 92;
const point = (v: number, r = R) => {
  const a = Math.PI * (1 - v / 100); // 0 → left, 100 → right
  return [CX + r * Math.cos(a), CY - r * Math.sin(a)];
};
const arc = (from: number, to: number) => {
  const [x1, y1] = point(from);
  const [x2, y2] = point(to);
  return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`;
};

export function ScoreGauge({ score, size = 280, dark, empty }: { score: number; size?: number; dark?: boolean; empty?: boolean }) {
  const s = Math.max(0, Math.min(100, Math.round(score)));
  const zone = zoneOf(s);
  const [mx, my] = point(Math.max(1, Math.min(99, s)));
  return (
    <svg viewBox="0 0 200 112" style={{ width: "100%", maxWidth: size, height: "auto" }} role="img" aria-label={empty ? tr("Score not checked yet") : tr("Score {s} out of 100, {z}", { s, z: zone.label })}>
      {ZONES.map((z) => (
        <path key={z.from} d={arc(z.from + 1.6, z.to - 1.6)} fill="none" stroke={z.color} strokeWidth="9" strokeLinecap="round" opacity={empty ? 0.25 : 1} />
      ))}
      {!empty && <circle cx={mx} cy={my} r="8.5" fill={dark ? "#041d15" : "#fff"} stroke={zone.color} strokeWidth="4.5" />}
      <text x={CX} y={CY - 8} textAnchor="middle" fontSize="40" fontWeight="800" fill={dark ? "#fff" : "#0e1a15"}>
        {empty ? "–" : s}
        {!empty && (
          <tspan fontSize="24" fontWeight="700">
            %
          </tspan>
        )}
      </text>
      <text x={CX - R} y={CY + 18} textAnchor="middle" fontSize="11" fontWeight="800" fill="#ef4444">
        0
      </text>
      <text x={CX + R} y={CY + 18} textAnchor="middle" fontSize="11" fontWeight="800" fill="#16a34a">
        100
      </text>
    </svg>
  );
}
