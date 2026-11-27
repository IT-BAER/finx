import { useEffect, useMemo, useState } from "react";
import offlineAPI from "../services/offlineAPI";
import { accountAPI } from "../services/api.jsx";
import { balanceSeries } from "../utils/accountsView";
import AnimatedAreaChart from "./AnimatedAreaChart.jsx";
import ChartLegend from "./ChartLegend.jsx";
import { useTranslation } from "../hooks/useTranslation";
import { getLocaleString } from "../utils/locale";

function toDate(value) {
  if (typeof value === "string" && /\d{4}-\d{2}-\d{2}/.test(value)) {
    const [y, m, d] = value.split("-").map((v) => parseInt(v, 10));
    return new Date(y, m - 1, d);
  }
  return new Date(value);
}

export default function PerSourceBalanceTrend({
  startDate,
  endDate,
  timeRange, // 'weekly' | 'monthly' | 'yearly'
  selectedSources = [],
  sources = [],
  incomeTrackingDisabled = false,
}) {
  const { t, formatCurrency, language } = useTranslation();
  const locale = getLocaleString(language);
  const [chartData, setChartData] = useState(null);
  const [legend, setLegend] = useState([]);

  const shouldFilter = useMemo(() => {
    return selectedSources.length > 0 && selectedSources.length < (sources?.length || Infinity);
  }, [selectedSources, sources]);

  const formatShortWeekday = (dateStr) => {
    const dateObj = toDate(dateStr);
    const weekday = dateObj.toLocaleDateString(locale, { weekday: "short" });
    return weekday.replace(/\.$/, "");
  };
  const getWeekNumber = (dateObj) => {
    const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  };

  useEffect(() => {
    (async () => {
      try {
        const all = await offlineAPI.getAllTransactions();
        const start = toDate(startDate);
        const end = toDate(endDate);
        end.setHours(23, 59, 59, 999);

        // Buckets
        const bucketStarts = [];
        const bucketEnds = [];
        const bucketLabels = [];
        if (timeRange === "weekly") {
          const cur = new Date(start);
          while (cur <= end) {
            const bs = new Date(cur);
            const be = new Date(cur);
            be.setHours(23, 59, 59, 999);
            bucketStarts.push(bs);
            bucketEnds.push(be);
            bucketLabels.push(`${bs.getFullYear()}-${String(bs.getMonth() + 1).padStart(2, "0")}-${String(bs.getDate()).padStart(2, "0")}`);
            cur.setDate(cur.getDate() + 1);
          }
        } else if (timeRange === "monthly") {
          // weekly buckets within month (Mon-Sun)
          let ws = new Date(start);
          const day = ws.getDay();
          const diff = ws.getDate() - day + (day === 0 ? -6 : 1);
          ws.setDate(diff);
          while (ws <= end) {
            const we = new Date(ws);
            we.setDate(ws.getDate() + 6);
            we.setHours(23, 59, 59, 999);
            bucketStarts.push(new Date(ws));
            bucketEnds.push(we);
            bucketLabels.push(`${ws.getFullYear()}-${String(ws.getMonth() + 1).padStart(2, "0")}-${String(ws.getDate()).padStart(2, "0")}`);
            ws.setDate(ws.getDate() + 7);
          }
        } else {
          // yearly -> monthly buckets
          const year = start.getFullYear();
          for (let m = 0; m < 12; m++) {
            const bs = new Date(year, m, 1);
            const be = new Date(year, m + 1, 0);
            be.setHours(23, 59, 59, 999);
            bucketStarts.push(bs);
            bucketEnds.push(be);
            bucketLabels.push(`${bs.getFullYear()}-${String(bs.getMonth() + 1).padStart(2, "0")}-01`);
          }
        }

        // Balance per account at each bucket end: openingBalance + accountDelta (transfers included).
        const balRes = await accountAPI.getBalances();
        const accounts = (balRes.data?.balances || []).filter((a) => !a.isArchived || shouldFilter);
        const selectedSet = new Set((selectedSources || []).map((x) => String(x)));
        const pool = shouldFilter ? accounts.filter((a) => selectedSet.has(String(a.id))) : accounts;
        const seriesById = balanceSeries(all, pool, bucketEnds, { skipIncome: incomeTrackingDisabled });
        const lastAbs = (s) => Math.abs(s.series[s.series.length - 1] || 0);
        const ranked = [...seriesById].sort((a, b) => lastAbs(b) - lastAbs(a));

        const palette = [
          "rgba(96, 165, 250, 1)",
          "rgba(248, 113, 113, 1)",
          "rgba(52, 211, 153, 1)",
          "rgba(251, 191, 36, 1)",
          "rgba(139, 92, 246, 1)",
          "rgba(16, 185, 129, 1)",
          "rgba(244, 114, 182, 1)",
          "rgba(209, 213, 219, 1)",
          "rgba(59, 130, 246, 1)",
          "rgba(234, 179, 8, 1)",
        ];

        const shown = shouldFilter ? ranked : ranked.slice(0, 5);
        const datasets = shown.map((s, i) => ({
          label: s.name,
          data: s.series,
          borderColor: palette[i % palette.length],
          backgroundColor: palette[i % palette.length].replace(", 1)", ", 0.12)"),
          borderWidth: 2,
          tension: 0.35,
          pointRadius: 0,
        }));

        if (!shouldFilter && ranked.length > 5) {
          const rest = ranked.slice(5);
          datasets.push({
            label: t("other"),
            data: bucketEnds.map((_, i) => rest.reduce((sum, s) => sum + (s.series[i] || 0), 0)),
            borderColor: "rgba(107, 114, 128, 1)",
            backgroundColor: "rgba(107, 114, 128, 0.12)",
            borderWidth: 2,
            tension: 0.35,
            pointRadius: 0,
          });
        }

        // Labels
        let labelsForChart = [];
        if (timeRange === "weekly") {
          labelsForChart = bucketLabels.map((d) => formatShortWeekday(d));
        } else if (timeRange === "monthly") {
          labelsForChart = bucketStarts.map((ws) => {
            const weekNumber = getWeekNumber(ws);
            return `${t("calendarWeekShort")} ${weekNumber}`;
          });
        } else {
          labelsForChart = bucketStarts.map((ms) => ms.toLocaleDateString(locale, { month: 'short' }));
        }

        setChartData({ labels: labelsForChart, datasets });
        const legendItems = datasets.map((ds) => ({ label: ds.label, color: ds.borderColor, total: Array.isArray(ds.data) && ds.data.length > 0 ? ds.data[ds.data.length - 1] : 0 }));
        setLegend(legendItems);
      } catch (e) {
        setChartData(null);
        setLegend([]);
      }
    })();
  }, [startDate, endDate, timeRange, selectedSources, sources, incomeTrackingDisabled, language, t]);

  return (
    <div className="h-full flex flex-col min-h-0">
      {chartData && chartData.labels?.length > 0 ? (
        <>
          <div className="md:hidden">
            <div className="w-full h-44">
              <AnimatedAreaChart
                labels={chartData.labels}
                datasets={chartData.datasets}
                formatValue={formatCurrency}
              />
            </div>
            {legend && legend.length > 0 && (
              <ChartLegend
                labels={legend.map((i) => i.label)}
                values={legend.map((i) => Math.abs(Number(i.total || 0)))}
                backgroundColor={legend.map((i) => i.color)}
                formatCurrency={formatCurrency}
              />
            )}
          </div>
          <div className="hidden md:flex flex-col w-full h-full flex-1 min-h-0">
            <div className="flex-1 min-h-0 w-full">
              <AnimatedAreaChart
                labels={chartData.labels}
                datasets={chartData.datasets}
                formatValue={formatCurrency}
                showLegend={false}
              />
            </div>
            {legend && legend.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
                {legend.map((item) => (
                  <div key={item.label} className="flex items-center space-x-2">
                    <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} aria-hidden="true" />
                    <span className="text-sm text-app font-medium">{item.label}</span>
                    <span className="text-sm text-muted">• {formatCurrency(Number(item.total || 0))}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="text-center py-8 text-muted">{t("noDataAvailable")}</div>
      )}
    </div>
  );
}

