
import { Text, View, useColorScheme } from 'react-native';

import Card from '@/components/card';
import EnergyBar from '@/components/energy-bar';
import { Colors } from '@/constants/theme';
import type { DashboardSummary } from '@/types/dashboard';
import { formatThaiDate } from '@/utils/format';

export default function DashboardSummaryView({
  data,
}: {
  data: DashboardSummary;
}) {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <View style={{ gap: 16 }}>
      {data.risk ? (
        <Card title="Risk Score">
          <Text style={{ fontSize: 48, fontWeight: '700', color: colors.text }}>
            {data.risk.score}
          </Text>
          <Text style={{ color: colors.text }}>
            ระดับความเสี่ยง: {data.risk.level}
          </Text>
          <Text style={{ color: colors.text }}>
            ข้อมูล ณ วันที่ {formatThaiDate(data.asOf)}
          </Text>
        </Card>
      ) : null}

      <Card title="Energy Mix">
        <EnergyBar shares={data.energyMix} />
        <Text style={{ color: colors.text }}>
          ผลิตไฟฟ้ารวม {data.indicators.totalGwh.toLocaleString('en-US')} GWh
        </Text>
        <Text style={{ color: colors.text }}>
          ข้อมูล ณ วันที่ {formatThaiDate(data.asOf)}
        </Text>
      </Card>

      <Card title="ตัวชี้วัดพลังงาน">
        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.text }}>
            สัดส่วนก๊าซธรรมชาติ: {data.indicators.naturalGasSharePct}%
          </Text>
          <Text style={{ color: colors.text }}>
            สัดส่วนพลังงานนำเข้า: {data.indicators.importSharePct}%
          </Text>
          <Text style={{ color: colors.text }}>
            สัดส่วนพลังงานหมุนเวียน: {data.indicators.renewableSharePct}%
          </Text>
          <Text style={{ color: colors.text }}>
            HHI: {data.indicators.hhi.toFixed(4)}
          </Text>
          <Text style={{ color: colors.text }}>
            การเปลี่ยนแปลงเทียบปีก่อน:{' '}
            {data.indicators.yoyTotalChangePct === null
              ? 'ไม่มีข้อมูล'
              : `${data.indicators.yoyTotalChangePct}%`}
          </Text>
        </View>
      </Card>

      {data.forecast ? (
        <Card title="ผลพยากรณ์">
          <Text style={{ color: colors.text }}>
            ยังไม่ได้เชื่อมต่อข้อมูลผลพยากรณ์
          </Text>
        </Card>
      ) : null}

      {data.anomalies ? (
        <Card title="ความผิดปกติ">
          <Text style={{ color: colors.text }}>
            พบ {data.anomalies.count} รายการ
          </Text>
          {data.anomalies.latest ? (
            <Text style={{ color: colors.text }}>
              ล่าสุด: {data.anomalies.latest}
            </Text>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}
