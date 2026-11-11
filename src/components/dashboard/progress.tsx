import { Card, CardHeader } from "@/components/ui/card";
import { progress } from "@/lib/demo";

const x = (index: number) => 43 + index * 101;
const y = (score: number) => 174 - score * 1.55;
const points = progress.map(({ score }, index) => `${x(index)},${y(score)}`).join(" ");

export function ProgressChart() {
  return <Card className="progress-card">
    <CardHeader>
      <div><h2>Compliance progress</h2><p>Readiness across the last six months</p></div>
      <span className="chart-legend"><span /> Readiness</span>
    </CardHeader>
    <figure className="chart">
      <svg viewBox="0 0 575 210" role="img" aria-labelledby="chart-title chart-description">
        <title id="chart-title">SOC 2 readiness, May to October</title>
        <desc id="chart-description">{progress.map(({ month, score }) => `${month} ${score}%`).join(", ")}</desc>
        <defs><linearGradient id="readiness-fill" x2="0%" y2="100%"><stop stopColor="#447cf8" stopOpacity=".22" /><stop offset="1" stopColor="#447cf8" stopOpacity=".015" /></linearGradient></defs>
        {[100, 75, 50, 25, 0].map((score) => <g key={score}>
          <text x="32" y={y(score) + 4} textAnchor="end">{score}%</text>
          <line x1="43" y1={y(score)} x2="550" y2={y(score)} className="chart-gridline" />
        </g>)}
        <polygon points={`43,174 ${points} 548,174`} fill="url(#readiness-fill)" />
        <polyline points={points} fill="none" stroke="#3266eb" strokeWidth="2.8" strokeLinejoin="round" />
        {progress.map(({ month, score }, index) => <g key={month}>
          <circle cx={x(index)} cy={y(score)} r={index === progress.length - 1 ? "5.2" : "3.3"} fill="white" stroke="#3266eb" strokeWidth="2"><title>{month} {score}%</title></circle>
          <text x={x(index)} y="199" textAnchor="middle">{month}</text>
        </g>)}
      </svg>
    </figure>
  </Card>;
}
