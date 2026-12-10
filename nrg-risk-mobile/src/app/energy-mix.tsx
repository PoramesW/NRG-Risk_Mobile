
import { useCallback, useEffect, useState } from 'react';
import {
  ScrollView,
  Text,
  Pressable,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '@/api/client';
import { useAuth } from '@/auth/auth-context';
import Card from '@/components/card';
import EnergyBar from '@/components/energy-bar';
import { Colors } from '@/constants/theme';

type EnergyMetaResponse = {
  energy_generation: {
    first_period: string;
    last_period: string;
    rows: number;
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

const FUEL_LABELS: Record<string, string> = {
  'NATURAL GAS': 'ก๊าซธรรมชาติ',
  IMPORTED: 'พลังงานนำเข้า',
  'RENEWABLE ENERGY': 'พลังงานหมุนเวียน',
  'COAL & LIGNITE': 'ถ่านหินและลิกไนต์',
  'HYDRO ELECTRICITY': 'พลังน้ำ',
  DIESEL: 'ดีเซล',
  'FUEL OIL': 'น้ำมันเตา',
};

const MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

export default function EnergyMixScreen() {
  const { token } = useAuth();
  const scheme = useColorScheme();
  const colors = {
  ...Colors[scheme === 'dark' ? 'dark' : 'light'],
  border: scheme === 'dark' ? '#334155' : '#E5EAF2',
};

  const [data, setData] = useState<EnergyMixResponse | null>(null);
  const [years, setYears] = useState<number[]>([]);
  const [selectedYear, setSelectedYear] = useState<number | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [showMonthList, setShowMonthList] = useState(false);
  const [showYearList, setShowYearList] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [firstPeriod, setFirstPeriod] = useState('');
  const [lastPeriod, setLastPeriod] = useState('');

  // โหลด Metadata เพื่อสร้างตัวเลือกเดือนและปีจาก Database
  useEffect(() => {
    let active = true;

    async function initialize() {
      if (!token) {
        setError('ไม่พบ Access Token กรุณาเข้าสู่ระบบใหม่');
        return;
      }

      setLoading(true);
      setError(null);

      try {
        const meta = await apiRequest<EnergyMetaResponse>(
          '/energy/meta',
          { token }
        );

        if (!active) return;

        const first = meta.energy_generation.first_period;
        const last = meta.energy_generation.last_period;

        setFirstPeriod(first);
        setLastPeriod(last);

        const [firstYear] = first.split('-').map(Number);
        const [lastYear, lastMonth] = last.split('-').map(Number);

        const availableYears = Array.from(
          { length: lastYear - firstYear + 1 },
          (_, index) => firstYear + index
        );

        setYears(availableYears);
        setSelectedYear(lastYear);
        setSelectedMonth(lastMonth);

        const result = await apiRequest<EnergyMixResponse>(
          `/energy/mix?period=${last}`,
          { token }
        );

        if (active) {
          setData(result);
        }
      } catch (e) {
        if (active) {
          setError(
            e instanceof Error ? e.message : 'ไม่สามารถโหลดข้อมูลได้'
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [token]);

  // ค้นหาข้อมูลรายเดือน
  const handleSearch = useCallback(async () => {
    if (!selectedYear || !selectedMonth) return;

    const period = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

    // ตรวจสอบช่วงข้อมูลจาก Metadata ก่อนเรียก API
    if (period < firstPeriod || period > lastPeriod) {
      setData(null);
      setError('ไม่มีข้อมูล');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const result = await apiRequest<EnergyMixResponse>(
        `/energy/mix?period=${period}`,
        { token }
      );

      if (result.items.length === 0 || result.total_gwh === 0) {
        setData(null);
        setError('ไม่มีข้อมูล');
      } else {
        setData(result);
      }
    } catch (e) {
      if (e instanceof Error && /not found|ไม่มีข้อมูล/i.test(e.message)) {
        setData(null);
        setError('ไม่มีข้อมูล');
      } else {
        setData(null);
        setError(
          e instanceof Error ? e.message : 'เกิดข้อผิดพลาดในการค้นหา'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth, firstPeriod, lastPeriod, token]);

  const displayedMonth = data
    ? MONTHS[Number(data.period.split('-')[1]) - 1]
    : '';

  const displayedYear = data?.period.split('-')[0] ?? '';

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView contentContainerStyle={{ padding: 20, gap: 18 }}>
        <View>
          <Text style={{ fontSize: 28, fontWeight: '700', color: colors.text }}>
            Energy Mix
          </Text>
          <Text style={{ color: colors.text, marginTop: 4 }}>
            สัดส่วนการผลิตไฟฟ้าแยกตามแหล่งพลังงาน
          </Text>
        </View>

        <Card title="ค้นหาข้อมูลรายเดือน">
          <View style={{ gap: 12 }}>
            <Text style={{ color: colors.text }}>เลือกเดือนและปี</Text>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              {/* Month Dropdown */}
              <View style={{ flex: 1 }}>
                <Pressable
                  onPress={() => {
                    setShowMonthList(!showMonthList);
                    setShowYearList(false);
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <Text style={{ color: colors.text }}>
                    {selectedMonth ? MONTHS[selectedMonth - 1] : 'เลือกเดือน'} ▼
                  </Text>
                </Pressable>
              </View>

              {/* Year Dropdown */}
              <View style={{ flex: 1 }}>
                <Pressable
                  onPress={() => {
                    setShowYearList(!showYearList);
                    setShowMonthList(false);
                  }}
                  style={{
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 10,
                    padding: 12,
                  }}
                >
                  <Text style={{ color: colors.text }}>
                    {selectedYear ?? 'เลือกปี'} ▼
                  </Text>
                </Pressable>
              </View>
            </View>

            {showMonthList ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  maxHeight: 200,
                }}
              >
                <ScrollView nestedScrollEnabled>
                  {MONTHS.map((month, index) => (
                    <Pressable
                      key={month}
                      onPress={() => {
                        setSelectedMonth(index + 1);
                        setShowMonthList(false);
                      }}
                      style={{ padding: 12 }}
                    >
                      <Text style={{ color: colors.text }}>
                        {month}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {showYearList ? (
              <View
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 10,
                  maxHeight: 200,
                }}
              >
                <ScrollView nestedScrollEnabled>
                  {years.map((year) => (
                    <Pressable
                      key={year}
                      onPress={() => {
                        setSelectedYear(year);
                        setShowYearList(false);
                      }}
                      style={{ padding: 12 }}
                    >
                      <Text style={{ color: colors.text }}>
                        {year}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}

            <Pressable
              onPress={handleSearch}
              disabled={loading}
              style={{
                backgroundColor: '#2563EB',
                padding: 14,
                borderRadius: 10,
                alignItems: 'center',
                opacity: loading ? 0.6 : 1,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                {loading ? 'กำลังค้นหา...' : 'ค้นหาข้อมูล'}
              </Text>
            </Pressable>
          </View>
        </Card>

        {loading ? (
          <Text style={{ color: colors.text }}>กำลังโหลดข้อมูล...</Text>
        ) : null}

        {error ? (
          <Card title="ผลการค้นหา">
            <Text style={{ color: colors.text }}>{error}</Text>
          </Card>
        ) : null}

        {data ? (
          <>
            <Card title="ปริมาณการผลิตไฟฟ้ารวม">
              <Text
                style={{ fontSize: 32, fontWeight: '700', color: colors.text }}
              >
                {data.total_gwh.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                })}
              </Text>
              <Text style={{ color: colors.text }}>GWh</Text>
              <Text style={{ color: colors.text, marginTop: 8 }}>
                {displayedMonth} {displayedYear}
              </Text>
            </Card>

            <Card title="สัดส่วนแหล่งพลังงาน">
              <EnergyBar
                shares={data.items.map((item) => ({
                  source: FUEL_LABELS[item.fuel_type] ?? item.fuel_type,
                  percent: item.share_pct,
                }))}
              />
            </Card>

            <Card title="รายละเอียดการผลิต">
              <View style={{ gap: 16 }}>
                {data.items.map((item) => (
                  <View key={item.fuel_type} style={{ gap: 4 }}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>
                      {FUEL_LABELS[item.fuel_type] ?? item.fuel_type}
                    </Text>

                    <Text style={{ color: colors.text }}>
                      {item.quantity_gwh.toLocaleString('en-US', {
                        maximumFractionDigits: 2,
                      })}{' '}
                      GWh
                    </Text>

                    <View
                      style={{
                        height: 7,
                        backgroundColor: colors.border,
                        borderRadius: 10,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          height: 7,
                          width: `${Math.min(item.share_pct, 100)}%`,
                          backgroundColor: '#3984D6',
                          borderRadius: 10,
                        }}
                      />
                    </View>

                    <Text style={{ color: colors.text }}>
                      {item.share_pct.toFixed(2)}%
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}
