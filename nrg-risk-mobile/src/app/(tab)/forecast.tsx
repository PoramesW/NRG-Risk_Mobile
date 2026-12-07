
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { apiRequest } from '@/api/client';
import { useAuth } from '@/auth/auth-context';

type FuelForecast = {
  baseline_gwh: number;
  predicted_residual_gwh: number;
  forecast_gwh: number;
};

type ForecastMonth = {
  period: string;
  total_gwh: number;
  fuels: Record<string, FuelForecast>;
};

type ForecastResponse = {
  model_name: string;
  strategy: string;
  unit: string;
  last_actual_period: string;
  forecast_horizon: number;
  fuel_types: string[];
  forecasts: ForecastMonth[];
};

const FUEL_LABELS: Record<string, string> = {
  'COAL & LIGNITE': 'ถ่านหินและลิกไนต์',
  DIESEL: 'ดีเซล',
  'FUEL OIL': 'น้ำมันเตา',
  'HYDRO ELECTRICITY': 'พลังงานน้ำ',
  IMPORTED: 'ไฟฟ้านำเข้า',
  'NATURAL GAS': 'ก๊าซธรรมชาติ',
  'RENEWABLE ENERGY': 'พลังงานหมุนเวียน',
};

const COLORS = {
  primary: '#2563EB',
  secondary: '#64748B',
  background: '#F5F7FB',
  card: '#FFFFFF',
  text: '#172033',
  muted: '#64748B',
  border: '#E5EAF2',
  success: '#16A34A',
  danger: '#DC2626',
  bar: '#3B82F6',
};

const formatNumber = (value: number) =>
  Number(value || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatPeriod = (period: string) => {
  const [year, month] = period.split('-');
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];

  return `${monthNames[Number(month) - 1] || month} ${year}`;
};

export default function ForecastScreen() {
  const { token } = useAuth();
  const scheme = useColorScheme();
  const dark = scheme === 'dark';

  const [data, setData] = useState<ForecastResponse | null>(null);
  const [selectedPeriod, setSelectedPeriod] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const theme = useMemo(() => ({
    background: dark ? '#101827' : COLORS.background,
    card: dark ? '#1B2638' : COLORS.card,
    text: dark ? '#F1F5F9' : COLORS.text,
    muted: dark ? '#A0AEC0' : COLORS.muted,
    border: dark ? '#334155' : COLORS.border,
    primary: dark ? '#60A5FA' : COLORS.primary,
  }), [dark]);

  const loadForecast = useCallback(async (isRefresh = false) => {
    if (!token) {
      setError('กรุณาเข้าสู่ระบบก่อนใช้งาน');
      setLoading(false);
      return;
    }

    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      setError('');

      const result = await apiRequest<ForecastResponse>('/forecast/', {
        token,
      });

      setData(result);

      setSelectedPeriod((current) => {
        if (
          current &&
          result.forecasts.some((item) => item.period === current)
        ) {
          return current;
        }

        return result.forecasts[0]?.period ?? null;
      });
    } catch (err: any) {
      setError(
        err?.message || 'ไม่สามารถโหลดข้อมูลพยากรณ์ได้ กรุณาลองใหม่อีกครั้ง'
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token]);

  useEffect(() => {
    loadForecast();
  }, [loadForecast]);

  const selectedForecast = useMemo(() => {
    return data?.forecasts.find(
      (item) => item.period === selectedPeriod
    ) ?? null;
  }, [data, selectedPeriod]);

  const maxTotal = useMemo(() => {
    if (!data?.forecasts.length) return 1;

    return Math.max(
      ...data.forecasts.map((item) => item.total_gwh),
      1
    );
  }, [data]);

  const averageTotal = useMemo(() => {
    if (!data?.forecasts.length) return 0;

    return data.forecasts.reduce(
      (sum, item) => sum + item.total_gwh,
      0
    ) / data.forecasts.length;
  }, [data]);

  if (loading) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingText, { color: theme.muted }]}>
          กำลังโหลดข้อมูลพยากรณ์...
        </Text>
      </SafeAreaView>
    );
  }

  if (error && !data) {
    return (
      <SafeAreaView style={[styles.center, { backgroundColor: theme.background }]}>
        <Text style={styles.errorIcon}>!</Text>
        <Text style={[styles.errorTitle, { color: theme.text }]}>
          โหลดข้อมูลไม่สำเร็จ
        </Text>
        <Text style={[styles.errorMessage, { color: theme.muted }]}>
          {error}
        </Text>

        <Pressable
          style={styles.retryButton}
          onPress={() => loadForecast()}
        >
          <Text style={styles.retryText}>ลองอีกครั้ง</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (!data) return null;

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: theme.background }]}
      edges={['top']}
    >
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.title, { color: theme.text }]}>
              Forecast
            </Text>
            <Text style={[styles.subtitle, { color: theme.muted }]}>
              การพยากรณ์การผลิตพลังงานไฟฟ้า
            </Text>
          </View>

          <Pressable
            style={[styles.refreshButton, { borderColor: theme.border }]}
            onPress={() => loadForecast(true)}
            disabled={refreshing}
          >
            {refreshing ? (
              <ActivityIndicator size="small" color={theme.primary} />
            ) : (
              <Text style={[styles.refreshText, { color: theme.primary }]}>
                ↻ รีเฟรช
              </Text>
            )}
          </Pressable>
        </View>

        {/* Model Information */}
        <View style={[styles.modelCard, { backgroundColor: theme.card }]}>
          <View style={styles.modelHeader}>
            <View>
              <Text style={[styles.sectionLabel, { color: theme.muted }]}>
                FORECAST MODEL
              </Text>
              <Text style={[styles.modelName, { color: theme.text }]}>
                {data.model_name}
              </Text>
            </View>

            <View style={styles.activeBadge}>
              <View style={styles.activeDot} />
              <Text style={styles.activeText}>Active</Text>
            </View>
          </View>

          <Text style={[styles.strategy, { color: theme.muted }]}>
            {data.strategy}
          </Text>

          <View style={[styles.modelDivider, { backgroundColor: theme.border }]} />

          <View style={styles.modelInfoRow}>
            <View>
              <Text style={[styles.infoLabel, { color: theme.muted }]}>
                ข้อมูลจริงล่าสุด
              </Text>
              <Text style={[styles.infoValue, { color: theme.text }]}>
                {data.last_actual_period}
              </Text>
            </View>

            <View>
              <Text style={[styles.infoLabel, { color: theme.muted }]}>
                Forecast Horizon
              </Text>
              <Text style={[styles.infoValue, { color: theme.text }]}>
                {data.forecast_horizon} เดือน
              </Text>
            </View>

            <View>
              <Text style={[styles.infoLabel, { color: theme.muted }]}>
                หน่วย
              </Text>
              <Text style={[styles.infoValue, { color: theme.text }]}>
                {data.unit}
              </Text>
            </View>
          </View>
        </View>

        {/* Summary */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          ภาพรวมการพยากรณ์
        </Text>

        <View style={styles.summaryRow}>
          <View style={[styles.summaryCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.summaryLabel, { color: theme.muted }]}>
              ค่าเฉลี่ยต่อเดือน
            </Text>
            <Text style={[styles.summaryValue, { color: theme.primary }]}>
              {formatNumber(averageTotal)}
            </Text>
            <Text style={[styles.summaryUnit, { color: theme.muted }]}>
              GWh / เดือน
            </Text>
          </View>

          <View style={[styles.summaryCard, { backgroundColor: theme.card }]}>
            <Text style={[styles.summaryLabel, { color: theme.muted }]}>
              จำนวนเดือน
            </Text>
            <Text style={[styles.summaryValue, { color: theme.text }]}>
              {data.forecasts.length}
            </Text>
            <Text style={[styles.summaryUnit, { color: theme.muted }]}>
              เดือนที่พยากรณ์
            </Text>
          </View>
        </View>

        {/* Monthly Forecast Chart */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          พยากรณ์รายเดือน
        </Text>

        <View style={[styles.chartCard, { backgroundColor: theme.card }]}>
          <Text style={[styles.chartSubtitle, { color: theme.muted }]}>
            ปริมาณการผลิตไฟฟ้ารวม (GWh)
          </Text>

          {data.forecasts.map((item) => {
            const percentage = Math.max(
              (item.total_gwh / maxTotal) * 100,
              1
            );

            const selected = item.period === selectedPeriod;

            return (
              <Pressable
                key={item.period}
                style={styles.barRow}
                onPress={() => setSelectedPeriod(item.period)}
              >
                <Text
                  style={[
                    styles.barMonth,
                    { color: selected ? theme.primary : theme.muted },
                  ]}
                >
                  {formatPeriod(item.period)}
                </Text>

                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${percentage}%`,
                        backgroundColor: selected
                          ? theme.primary
                          : dark ? '#47658C' : '#93B4E8',
                      },
                    ]}
                  />
                </View>

                <Text style={[styles.barValue, { color: theme.text }]}>
                  {formatNumber(item.total_gwh)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Selected Month Detail */}
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          รายละเอียดรายเดือน
        </Text>

        <View style={[styles.detailCard, { backgroundColor: theme.card }]}>
          <Text style={[styles.detailLabel, { color: theme.muted }]}>
            เลือกเดือนที่ต้องการดู
          </Text>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.monthSelector}
          >
            {data.forecasts.map((item) => {
              const selected = item.period === selectedPeriod;

              return (
                <Pressable
                  key={item.period}
                  onPress={() => setSelectedPeriod(item.period)}
                  style={[
                    styles.monthButton,
                    {
                      backgroundColor: selected
                        ? theme.primary
                        : theme.background,
                      borderColor: selected
                        ? theme.primary
                        : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.monthButtonText,
                      { color: selected ? '#FFFFFF' : theme.text },
                    ]}
                  >
                    {formatPeriod(item.period)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {selectedForecast && (
            <>
              <View style={[styles.totalBox, { backgroundColor: theme.background }]}>
                <Text style={[styles.totalLabel, { color: theme.muted }]}>
                  ปริมาณการผลิตไฟฟ้ารวม
                </Text>
                <Text style={[styles.totalValue, { color: theme.primary }]}>
                  {formatNumber(selectedForecast.total_gwh)}
                </Text>
                <Text style={[styles.totalUnit, { color: theme.muted }]}>
                  GWh
                </Text>
              </View>

              <Text style={[styles.fuelTitle, { color: theme.text }]}>
                แยกตามประเภทเชื้อเพลิง
              </Text>

              {data.fuel_types.map((fuel) => {
                const detail = selectedForecast.fuels[fuel];

                if (!detail) return null;

                return (
                  <View
                    key={fuel}
                    style={[styles.fuelItem, { borderBottomColor: theme.border }]}
                  >
                    <Text style={[styles.fuelName, { color: theme.text }]}>
                      {FUEL_LABELS[fuel] || fuel}
                    </Text>

                    <Text style={[styles.fuelCode, { color: theme.muted }]}>
                      {fuel}
                    </Text>

                    <View style={styles.fuelValues}>
                      <View style={styles.fuelValueBox}>
                        <Text style={[styles.fuelValueLabel, { color: theme.muted }]}>
                          Baseline
                        </Text>
                        <Text style={[styles.fuelValue, { color: theme.text }]}>
                          {formatNumber(detail.baseline_gwh)}
                        </Text>
                      </View>

                      <View style={styles.fuelValueBox}>
                        <Text style={[styles.fuelValueLabel, { color: theme.muted }]}>
                          Residual
                        </Text>
                        <Text
                          style={[
                            styles.fuelValue,
                            {
                              color: detail.predicted_residual_gwh >= 0
                                ? COLORS.success
                                : COLORS.danger,
                            },
                          ]}
                        >
                          {detail.predicted_residual_gwh > 0 ? '+' : ''}
                          {formatNumber(detail.predicted_residual_gwh)}
                        </Text>
                      </View>

                      <View style={styles.fuelValueBox}>
                        <Text style={[styles.fuelValueLabel, { color: theme.muted }]}>
                          Forecast
                        </Text>
                        <Text style={[styles.fuelValue, { color: theme.primary }]}>
                          {formatNumber(detail.forecast_gwh)}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </View>

        <Text style={[styles.footer, { color: theme.muted }]}>
          ผลพยากรณ์คำนวณจากโมเดล {data.model_name}
          {'\n'}ข้อมูลพลังงานย้อนหลังถึง {data.last_actual_period}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    padding: 20,
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 22,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
  },
  subtitle: {
    fontSize: 13,
    marginTop: 4,
  },
  refreshButton: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  refreshText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modelCard: {
    borderRadius: 16,
    padding: 18,
    marginBottom: 24,
  },
  modelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  modelName: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 7,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 20,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: '#16A34A',
    marginRight: 5,
  },
  activeText: {
    color: '#15803D',
    fontSize: 11,
    fontWeight: '700',
  },
  strategy: {
    fontSize: 12,
    marginTop: 8,
  },
  modelDivider: {
    height: 1,
    marginVertical: 16,
  },
  modelInfoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  infoLabel: {
    fontSize: 11,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '700',
    marginTop: 5,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 24,
  },
  summaryCard: {
    flex: 1,
    padding: 16,
    borderRadius: 14,
  },
  summaryLabel: {
    fontSize: 12,
  },
  summaryValue: {
    fontSize: 23,
    fontWeight: '800',
    marginTop: 9,
  },
  summaryUnit: {
    fontSize: 11,
    marginTop: 4,
  },
  chartCard: {
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
  },
  chartSubtitle: {
    fontSize: 12,
    marginBottom: 18,
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 13,
    gap: 9,
  },
  barMonth: {
    width: 65,
    fontSize: 11,
    fontWeight: '600',
  },
  barTrack: {
    flex: 1,
    height: 12,
    borderRadius: 10,
    backgroundColor: '#E8EDF5',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 10,
  },
  barValue: {
    width: 82,
    textAlign: 'right',
    fontSize: 10,
    fontWeight: '600',
  },
  detailCard: {
    borderRadius: 16,
    padding: 16,
  },
  detailLabel: {
    fontSize: 12,
    marginBottom: 12,
  },
  monthSelector: {
    gap: 8,
    paddingBottom: 16,
  },
  monthButton: {
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  monthButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  totalBox: {
    borderRadius: 12,
    padding: 18,
    alignItems: 'center',
    marginBottom: 20,
  },
  totalLabel: {
    fontSize: 12,
  },
  totalValue: {
    fontSize: 29,
    fontWeight: '800',
    marginTop: 7,
  },
  totalUnit: {
    fontSize: 11,
    marginTop: 3,
  },
  fuelTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 10,
  },
  fuelItem: {
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  fuelName: {
    fontSize: 13,
    fontWeight: '700',
  },
  fuelCode: {
    fontSize: 10,
    marginTop: 3,
  },
  fuelValues: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 5,
  },
  fuelValueBox: {
    flex: 1,
  },
  fuelValueLabel: {
    fontSize: 10,
    marginBottom: 5,
  },
  fuelValue: {
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    fontSize: 10,
    textAlign: 'center',
    lineHeight: 17,
    marginTop: 22,
  },
  errorIcon: {
    fontSize: 38,
    fontWeight: '800',
    color: '#DC2626',
  },
  errorTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginTop: 12,
  },
  errorMessage: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
  },
  retryButton: {
    backgroundColor: '#2563EB',
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 12,
    marginTop: 20,
  },
  retryText: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
