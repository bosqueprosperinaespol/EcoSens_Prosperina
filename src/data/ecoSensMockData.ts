export type Station = {
  id: string;
  name: string;
  location: string;
  sensors: string[];
  status: "online" | "offline";
  createdAt: string;
  voltage: number;
  current: number;
  humidity: number;
  /** Potencia nominal del panel (Wp): lo máximo en condiciones ideales. */
  ratedPower: number;
  lastSeenMinutes: number;
};

export type Measurement = {
  id: string;
  stationId: string;
  voltage?: number;
  current?: number;
  humidity?: number;
  /** Índice UV medido junto al panel. */
  uv?: number;
  /** Derivada: voltaje × corriente (W). Nunca viene del sensor. */
  power?: number;
  timestamp: number;
};

export const stations: Station[] = [
  {
    id: "EST-001",
    name: "Estación Prosperina 01",
    location: "Ubicación por confirmar",
    sensors: ["Voltaje (V)", "Corriente (A)", "Humedad (%)", "UV (índice)"],
    status: "online",
    createdAt: "2026-02-12",
    voltage: 12.6,
    current: 2.4,
    humidity: 68,
    ratedPower: 50,
    lastSeenMinutes: 1,
  },
  {
    id: "EST-002",
    name: "Estación Prosperina 02",
    location: "Ubicación por confirmar",
    sensors: ["Voltaje (V)", "Corriente (A)", "Humedad (%)", "UV (índice)"],
    status: "online",
    createdAt: "2026-03-05",
    voltage: 12.3,
    current: 2.1,
    humidity: 74,
    ratedPower: 50,
    lastSeenMinutes: 2,
  },
  {
    id: "EST-003",
    name: "Estación Prosperina 03",
    location: "Ubicación por confirmar",
    sensors: ["Voltaje (V)", "Corriente (A)", "Humedad (%)", "UV (índice)"],
    status: "offline",
    createdAt: "2026-04-19",
    voltage: 11.9,
    current: 1.8,
    humidity: 81,
    ratedPower: 40,
    lastSeenMinutes: 46,
  },
  {
    id: "EST-004",
    name: "Estación Prosperina 04",
    location: "Ubicación por confirmar",
    sensors: ["Voltaje (V)", "Corriente (A)", "Humedad (%)", "UV (índice)"],
    status: "online",
    createdAt: "2026-05-22",
    voltage: 13.2,
    current: 2.6,
    humidity: 62,
    ratedPower: 60,
    lastSeenMinutes: 3,
  },
];

/** Índice UV típico de Guayaquil a mediodía con cielo despejado. */
export const UV_FULL_SUN = 11;
/** Debajo de este UV la comparación con el panel es ruido (amanecer, noche). */
export const UV_MIN_FOR_PERFORMANCE = 3;

export function withPower(reading: Omit<Measurement, "power">): Measurement {
  return typeof reading.voltage === "number" && typeof reading.current === "number"
    ? { ...reading, power: Number((reading.voltage * reading.current).toFixed(1)) }
    : reading;
}

/**
 * Potencia que debería dar el panel según el UV medido.
 * shortcut: asume que la irradiancia es proporcional al índice UV; si se instala
 * un piranómetro (W/m²), usar esa lectura en lugar del UV.
 */
export function expectedPower(station: Station, uv: number) {
  return station.ratedPower * Math.min(uv / UV_FULL_SUN, 1);
}

/** Rendimiento (0–1+) de una lectura frente a lo esperado por el UV; null si no aplica. */
export function performanceRatio(station: Station, reading: Measurement) {
  if (typeof reading.power !== "number" || typeof reading.uv !== "number") return null;
  if (reading.uv < UV_MIN_FOR_PERFORMANCE) return null;
  return reading.power / expectedPower(station, reading.uv);
}

const now = Date.now();
const SAMPLE_HOURS = [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22];
// Ruido determinístico para que la demo sea igual en cada recarga.
const noise = (seed: number) => {
  const value = Math.sin(seed * 12.9898) * 43758.5453;
  return value - Math.floor(value);
};

const rawMeasurements = Array.from({ length: 761 }, (_, dayIndex) => {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() - (760 - dayIndex));
  const month = day.getMonth();
  // Temporada lluviosa (ene–abr): más nubes; temporada seca (jun–nov): garúa.
  const clearness = (month <= 3 ? 0.55 : 0.7) + noise(dayIndex) * 0.35;

  return SAMPLE_HOURS.flatMap((hour, sampleIndex) => {
    const timestamp = new Date(day);
    timestamp.setHours(hour);
    if (timestamp.getTime() > now) return [];
    const sun = Math.max(0, Math.sin((Math.PI * (hour - 6)) / 12));
    const uv = Number((UV_FULL_SUN * sun * clearness).toFixed(1));

    return stations.flatMap((station, stationIndex) => {
      if (station.status === "offline" && timestamp.getTime() > now - station.lastSeenMinutes * 60 * 1000) return [];
      if ((dayIndex + stationIndex * 11) % 79 === 0) return [];
      // Simulación: algo tapa el panel de EST-002 en los últimos 5 días.
      const blocked = station.id === "EST-002" && dayIndex >= 755 ? 0.4 : 1;
      const efficiency = (0.82 + noise(dayIndex * 7 + stationIndex + sampleIndex) * 0.12) * blocked;
      const voltage = Number((station.voltage - 0.4 + sun * clearness * 0.8).toFixed(1));
      const current = Number(((station.ratedPower * sun * clearness * efficiency) / voltage).toFixed(2));
      const missingHumidity = sampleIndex === 6 && (dayIndex + stationIndex * 7) % 127 === 0;
      const humidity = Math.round(station.humidity - sun * 10 + noise(dayIndex + stationIndex) * 6);

      return [withPower({
        id: `reading-${station.id}-${dayIndex}-${sampleIndex}`,
        stationId: station.id,
        voltage,
        current,
        uv,
        ...(missingHumidity ? {} : { humidity }),
        timestamp: timestamp.getTime(),
      })];
    });
  });
}).flat();

export const measurements: Measurement[] = rawMeasurements;

const HOUR = 60 * 60 * 1000;

/**
 * Energía generada (Wh): integra la potencia entre lecturas seguidas de cada estación.
 * Huecos de más de 3 h no se cuentan, para no inventar energía donde no hubo datos.
 */
export function energyWh(readings: Measurement[]) {
  const byStation = new Map<string, Measurement[]>();
  readings.forEach((item) => {
    if (typeof item.power === "number") byStation.set(item.stationId, [...(byStation.get(item.stationId) ?? []), item]);
  });
  let total = 0;
  byStation.forEach((list) => {
    list.sort((a, b) => a.timestamp - b.timestamp);
    for (let i = 1; i < list.length; i++) {
      const hours = (list[i].timestamp - list[i - 1].timestamp) / HOUR;
      if (hours <= 3) total += ((list[i - 1].power as number) + (list[i].power as number)) / 2 * hours;
    }
  });
  return total;
}

/** Rendimiento promedio (0–1+) de un grupo de lecturas frente a lo esperado por el UV. */
export function averagePerformance(readings: Measurement[]) {
  let actual = 0;
  let expected = 0;
  readings.forEach((reading) => {
    const station = stations.find((item) => item.id === reading.stationId);
    if (!station || performanceRatio(station, reading) === null) return;
    actual += reading.power as number;
    expected += expectedPower(station, reading.uv as number);
  });
  return expected ? actual / expected : null;
}

/** Fecha local AAAA-MM-DD de una lectura. */
export function dayKey(timestamp: number) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export type DaySummary = { day: string; energy: number; performance: number | null; maxUv: number | null; count: number };

/** Energía, rendimiento y UV máximo por día, de los últimos `days` días (incluye hoy). */
export function dailySummaries(readings: Measurement[], days: number, at = now): DaySummary[] {
  const from = new Date(at);
  from.setHours(0, 0, 0, 0);
  from.setDate(from.getDate() - (days - 1));
  const groups = new Map<string, Measurement[]>();
  readings.forEach((reading) => {
    if (reading.timestamp < from.getTime()) return;
    const key = dayKey(reading.timestamp);
    groups.set(key, [...(groups.get(key) ?? []), reading]);
  });
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(from);
    date.setDate(date.getDate() + index);
    const key = dayKey(date.getTime());
    const list = groups.get(key) ?? [];
    const uvs = list.map((item) => item.uv).filter((value): value is number => typeof value === "number");
    return {
      day: key,
      energy: energyWh(list),
      performance: averagePerformance(list.filter((item) => (item.uv ?? 0) >= HIGH_UV)),
      maxUv: uvs.length ? Math.max(...uvs) : null,
      count: list.length,
    };
  });
}

/** Potencia real y esperada (por el UV) sumadas por momento, para dibujar ambas curvas. */
export function productionTimeline(readings: Measurement[]) {
  const points = new Map<number, { actual: number; expected: number; uv: number }>();
  readings.forEach((reading) => {
    const station = stations.find((item) => item.id === reading.stationId);
    if (!station || typeof reading.power !== "number") return;
    const point = points.get(reading.timestamp) ?? { actual: 0, expected: 0, uv: 0 };
    point.actual += reading.power;
    point.expected += typeof reading.uv === "number" ? expectedPower(station, reading.uv) : 0;
    point.uv = Math.max(point.uv, reading.uv ?? 0);
    points.set(reading.timestamp, point);
  });
  return [...points.entries()].sort((a, b) => a[0] - b[0]).map(([timestamp, point]) => ({ timestamp, ...point }));
}

/** Con este UV o más ya debería haber buena producción. */
export const HIGH_UV = 6;
/** Por debajo de este rendimiento, con UV alto, sospechamos sombra o suciedad. */
export const LOW_PERFORMANCE = 0.6;

export type DemoAlert = {
  id: string;
  stationId: string;
  title: string;
  description: string;
  severity: "critical" | "warning" | "info";
  timestamp: number;
  resolved: boolean;
};

/** Busca paneles que rinden poco cuando hay mucho sol en los últimos 3 días. */
export function detectObstructions(data: Measurement[], at = now): DemoAlert[] {
  return stations.flatMap((station) => {
    const sunny = data.filter((reading) =>
      reading.stationId === station.id &&
      reading.timestamp >= at - 3 * 24 * HOUR &&
      typeof reading.uv === "number" && reading.uv >= HIGH_UV,
    );
    const performance = averagePerformance(sunny);
    if (sunny.length < 3 || performance === null || performance >= LOW_PERFORMANCE) return [];
    return [{
      id: `obstruction-${station.id}`,
      stationId: station.id,
      title: "Posible sombra o suciedad en el panel",
      description: `Con UV alto, el panel produjo solo el ${Math.round(performance * 100)}% de lo esperado en los últimos 3 días. Revisar si algo lo está tapando.`,
      severity: "warning" as const,
      timestamp: Math.max(...sunny.map((reading) => reading.timestamp)),
      resolved: false,
    }];
  });
}

export const demoAlerts: DemoAlert[] = [
  ...detectObstructions(measurements),
  {
    id: "alert-001",
    stationId: "EST-003",
    title: "Sin comunicación",
    description: "La estación no envía mediciones desde hace 46 minutos.",
    severity: "critical",
    timestamp: now - 12 * 60 * 1000,
    resolved: false,
  },
  {
    id: "alert-002",
    stationId: "EST-002",
    title: "Humedad elevada",
    description: "Evento de ejemplo para revisar las condiciones del sensor.",
    severity: "warning",
    timestamp: now - 54 * 60 * 1000,
    resolved: false,
  },
  {
    id: "alert-004",
    stationId: "EST-004",
    title: "Registro incompleto",
    description: "Una medición de ejemplo no incluye el valor de humedad.",
    severity: "warning",
    timestamp: now - 6 * 60 * 60 * 1000,
    resolved: false,
  },
  {
    id: "alert-003",
    stationId: "EST-001",
    title: "Conexión restablecida",
    description: "La estación volvió a enviar datos correctamente.",
    severity: "info",
    timestamp: now - 3 * 60 * 60 * 1000,
    resolved: true,
  },
];
