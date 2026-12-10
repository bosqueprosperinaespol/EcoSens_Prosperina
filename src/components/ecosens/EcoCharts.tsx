import Chart from "react-apexcharts";
import type { ApexOptions } from "apexcharts";
import { LOW_PERFORMANCE, type DaySummary } from "../../data/ecoSensMockData";

const font = "\"DM Sans\", Outfit, sans-serif";
const baseChart: ApexOptions["chart"] = { fontFamily: font, toolbar: { show: false }, zoom: { enabled: false }, animations: { speed: 400 } };
const grid: ApexOptions["grid"] = { borderColor: "#eef2ef", strokeDashArray: 3, padding: { left: 6, right: 6 } };
const axisLabels = { style: { colors: "#8a968e", fontSize: "10px" } };

export function performanceColor(value: number | null) {
  if (value === null) return "#c9d2cc";
  if (value < LOW_PERFORMANCE) return "#d93a3a";
  if (value < 0.75) return "#e8a33a";
  return "#168452";
}

/** Lo que generó el panel frente a lo que debería generar con el sol que hubo (según el UV). */
export function ProductionChart({ points, height = 260 }: {
  points: Array<{ timestamp: number; actual: number; expected: number }>;
  height?: number;
}) {
  const options: ApexOptions = {
    chart: { ...baseChart, type: "line" },
    colors: ["#e07b12", "#7a4fd0"],
    stroke: { curve: "smooth", width: [2.5, 2], dashArray: [0, 6] },
    fill: { type: ["gradient", "solid"], opacity: [1, 1], gradient: { opacityFrom: 0.45, opacityTo: 0.02 } },
    dataLabels: { enabled: false },
    grid,
    legend: { position: "top", horizontalAlign: "left", fontSize: "11px", markers: { size: 5 } },
    xaxis: { type: "datetime", labels: { ...axisLabels, datetimeUTC: false, format: "HH:mm" }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { ...axisLabels, formatter: (value) => `${Math.round(value)} W` }, min: 0 },
    tooltip: { x: { format: "dd MMM HH:mm" }, y: { formatter: (value) => `${value.toFixed(1)} W` } },
  };
  const series = [
    { name: "Generada", type: "area", data: points.map((point) => [point.timestamp, Number(point.actual.toFixed(1))]) },
    { name: "Esperada por el sol (UV)", type: "line", data: points.map((point) => [point.timestamp, Number(point.expected.toFixed(1))]) },
  ];
  if (!points.length) return <p className="eco-empty">No hay lecturas de potencia en este periodo.</p>;
  return <Chart options={options} series={series as ApexAxisChartSeries} type="line" height={height} />;
}

/** Barras de energía diaria; el color de cada barra dice si ese día el panel rindió bien. */
export function DailyEnergyChart({ days, height = 240 }: { days: DaySummary[]; height?: number }) {
  const options: ApexOptions = {
    chart: { ...baseChart, type: "bar" },
    plotOptions: { bar: { columnWidth: "62%", borderRadius: 4, borderRadiusApplication: "end", distributed: true } },
    colors: days.map((day) => day.count ? performanceColor(day.performance) : "#e4e9e6"),
    dataLabels: { enabled: false },
    legend: { show: false },
    grid,
    xaxis: {
      categories: days.map((day) => day.day),
      labels: { ...axisLabels, rotate: 0, hideOverlappingLabels: true, formatter: (value: string) => value ? `${Number(value.slice(8))}/${Number(value.slice(5, 7))}` : value },
      tickAmount: 10,
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: { labels: { ...axisLabels, formatter: (value) => `${Math.round(value)} Wh` } },
    tooltip: {
      custom: ({ dataPointIndex }) => {
        const day = days[dataPointIndex];
        const performance = day.performance === null ? "sin sol fuerte" : `${Math.round(day.performance * 100)}% de lo esperado`;
        return `<div class="eco-tooltip"><b>${day.day}</b><span>${Math.round(day.energy)} Wh generados</span><span>Rendimiento: ${performance}</span><span>UV máx.: ${day.maxUv ?? "—"}</span></div>`;
      },
    },
  };
  return <Chart options={options} series={[{ name: "Energía", data: days.map((day) => Math.round(day.energy)) }]} type="bar" height={height} />;
}

/** Anillo de rendimiento (0–100 %). */
export function PerformanceRing({ value, size = 150, label = "rendimiento" }: { value: number | null; size?: number; label?: string }) {
  const options: ApexOptions = {
    chart: { ...baseChart, type: "radialBar", sparkline: { enabled: true } },
    colors: [performanceColor(value)],
    plotOptions: {
      radialBar: {
        hollow: { size: "62%" },
        track: { background: "#eef2ef" },
        dataLabels: {
          name: { show: true, offsetY: 18, color: "#7d8b82", fontSize: "10px" },
          value: { offsetY: -10, color: "#1c3e2d", fontSize: "22px", fontWeight: 700, formatter: () => value === null ? "—" : `${Math.round(value * 100)}%` },
        },
      },
    },
    stroke: { lineCap: "round" },
    labels: [label],
  };
  return <Chart options={options} series={[value === null ? 0 : Math.min(100, Math.round(value * 100))]} type="radialBar" height={size} width={size} />;
}

/** Arco del día (6:00 → 18:00 en Guayaquil) con el sol en la hora actual. */
export function SunArc({ at = Date.now() }: { at?: number }) {
  const date = new Date(at);
  const hour = date.getHours() + date.getMinutes() / 60;
  const progress = (hour - 6) / 12;
  const isDay = progress >= 0 && progress <= 1;
  const angle = Math.PI * (1 - Math.min(Math.max(progress, 0), 1));
  const x = 100 + 80 * Math.cos(angle);
  const y = 95 - 80 * Math.sin(angle);
  return (
    <svg className="eco-sun-arc" viewBox="0 0 200 110" role="img" aria-label={isDay ? "Posición del sol en el día" : "Es de noche"}>
      <path d="M20 95 A80 80 0 0 1 180 95" fill="none" stroke="rgba(255,255,255,.35)" strokeWidth="2" strokeDasharray="4 5" />
      {isDay && <path d={`M20 95 A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke="#ffd27a" strokeWidth="3" strokeLinecap="round" />}
      <line x1="8" x2="192" y1="95" y2="95" stroke="rgba(255,255,255,.3)" />
      {isDay
        ? <><circle cx={x} cy={y} r="13" fill="#ffd27a" opacity=".3" /><circle cx={x} cy={y} r="8" fill="#ffc34d" /></>
        : <path d="M106 30a14 14 0 1 0 12 20a11 11 0 1 1 -12 -20z" fill="#e9eefc" />}
      <text x="20" y="108" fill="rgba(255,255,255,.75)" fontSize="9" textAnchor="middle">6:00</text>
      <text x="180" y="108" fill="rgba(255,255,255,.75)" fontSize="9" textAnchor="middle">18:00</text>
    </svg>
  );
}
