
export type RiskLevel = 'low' | 'medium' | 'high';

export type EnergyShare = {
  source: string;
  percent: number;
};

export type ForecastStatus = 'ready' | 'pending' | 'failed';

export type ForecastHorizon = {
  months: 1 | 3 | 6 | 12;
  status: ForecastStatus;
};

export type DashboardSummary = {
  asOf: string;
  isSample: boolean;

  // null หมายถึง Backend ยังไม่มีข้อมูลส่วนนี้
  risk: {
    score: number;
    level: RiskLevel;
  } | null;

  energyMix: EnergyShare[];

  indicators: {
    totalGwh: number;
    importSharePct: number;
    renewableSharePct: number;
    naturalGasSharePct: number;
    hhi: number;
    yoyTotalChangePct: number | null;
  };

  forecast: {
    generatedAt: string | null;
    horizons: ForecastHorizon[];
  } | null;

  anomalies: {
    count: number;
    latest: string | null;
  } | null;
};
