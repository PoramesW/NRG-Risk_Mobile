
import { apiRequest } from './client';
import type { DashboardSummary } from '@/types/dashboard';

type EnergyMetaResponse = {
  energy_generation: {
    unit: string;
    rows: number;
    first_period: string;
    last_period: string;
    fuel_types: string[];
  };
  gas_import_share: {
    unit: string;
    rows: number;
    first_period: string;
    last_period: string;
    sources: string[];
  };
};

type EnergyMixResponse = {
  period: string;
  months_covered: number;
  unit: string;
  total_gwh: number;
  items: {
    fuel_type: string;
    quantity_gwh: number;
    share_pct: number;
  }[];
};

type EnergyIndicatorsResponse = {
  period: string;
  months_covered: number;
  total_gwh: number;
  import_share_pct: number;
  renewable_share_pct: number;
  natural_gas_share_pct: number;
  top_fuel: {
    fuel_type: string;
    share_pct: number;
  };
  fuel_concentration_hhi: number;
  yoy_total_change_pct: number | null;
  gas_import_sources: {
    months_covered: number;
    average_share_pct: {
      LNG: number;
      MYANMAR: number;
    };
    concentration_hhi: number;
  };
};

const FUEL_LABELS: Record<string, string> = {
  'NATURAL GAS': 'ก๊าซธรรมชาติ',
  IMPORTED: 'พลังงานนำเข้า',
  'RENEWABLE ENERGY': 'พลังงานหมุนเวียน',
  'COAL & LIGNITE': 'ถ่านหินและลิกไนต์',
  'HYDRO ELECTRICITY': 'พลังน้ำ',
  DIESEL: 'ดีเซล',
  'FUEL OIL': 'น้ำมันเตา',
};

export async function getDashboardSummary(
  token: string | null
): Promise<DashboardSummary> {
  if (!token) {
    throw new Error('ไม่พบ Access Token กรุณาเข้าสู่ระบบใหม่');
  }

  // อ่านช่วงข้อมูลล่าสุดจาก Metadata
  const meta = await apiRequest<EnergyMetaResponse>(
    '/energy/meta',
    { token }
  );

  const period = meta.energy_generation.last_period;
  console.log('[Dashboard] Latest period:', period);

  // ดึงข้อมูล Mix และ Indicators ของเดือนล่าสุด
  const [mix, indicators] = await Promise.all([
    apiRequest<EnergyMixResponse>(
      `/energy/mix?period=${period}`,
      { token }
    ),
    apiRequest<EnergyIndicatorsResponse>(
      `/energy/indicators?period=${period}`,
      { token }
    ),
  ]);
  
  console.log('[Dashboard] Real API data:', {
  period: mix.period,
  totalGwh: mix.total_gwh,
  energyMix: mix.items,
  indicators,
  });

  return {
    asOf: `${period}-01`,
    isSample: false,

    // ยังไม่มี API Risk Score
    risk: null,

    energyMix: mix.items.map((item) => ({
      source: FUEL_LABELS[item.fuel_type] ?? item.fuel_type,
      percent: item.share_pct,
    })),

    indicators: {
      totalGwh: indicators.total_gwh,
      importSharePct: indicators.import_share_pct,
      renewableSharePct: indicators.renewable_share_pct,
      naturalGasSharePct: indicators.natural_gas_share_pct,
      hhi: indicators.fuel_concentration_hhi,
      yoyTotalChangePct: indicators.yoy_total_change_pct,
    },

    // ยังไม่มี API ผลพยากรณ์
    forecast: null,

    // ยังไม่มี API ตรวจจับความผิดปกติ
    anomalies: null,
  };
}
