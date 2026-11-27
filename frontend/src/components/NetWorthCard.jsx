import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { accountAPI } from "../services/api.jsx";
import { useTranslation } from "../hooks/useTranslation";
import { splitAccounts, sparklinePaths } from "../utils/accountsView";
import Card from "./Card";

// Overview "accounts" card: net worth from /api/accounts/net-worth with its 12-month trend,
// and the first 4 own accounts by sort order.
export default function NetWorthCard({ className = "" }) {
  const { t, formatCurrency } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [nw, bal] = await Promise.all([accountAPI.getNetWorth(12), accountAPI.getBalances()]);
        if (cancelled) return;
        setData(nw.data || null);
        setAccounts(splitAccounts(bal.data?.balances || []).active.slice(0, 4));
        setError(null);
      } catch (err) {
        if (!cancelled) {
          console.error("Failed to fetch net worth:", err);
          setError(err.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const values = useMemo(() => (data?.trend || []).map((p) => Number(p.value) || 0), [data?.trend]);
  const paths = useMemo(() => sparklinePaths(values), [values]);
  const up = values.length < 2 || values[values.length - 1] >= values[0];
  const stroke = up ? "#10b981" : "#ef4444";

  if (loading) {
    return (
      <Card variant="insight-card" className={className}>
        <div className="p-5 flex items-center gap-4">
          <div className="insight-skeleton w-11 h-11" />
          <div className="flex-1 space-y-2">
            <div className="insight-skeleton h-3 w-20" />
            <div className="insight-skeleton h-7 w-32" />
          </div>
        </div>
      </Card>
    );
  }

  if (error) {
    return (
      <Card variant="insight-card" className={className}>
        <div className="p-5">
          <p className="text-sm text-red-500">{t("errorLoading") || "Error loading data"}</p>
        </div>
      </Card>
    );
  }

  const netWorth = data?.netWorth || 0;

  return (
    <Card variant="insight-card" className={className}>
      <div className="p-5 flex flex-col h-full min-h-0">
        <div className="flex items-start gap-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted mb-0.5">{t("netWorth")}</p>
            <p className={`text-2xl font-bold insight-value ${netWorth >= 0 ? "text-app" : "text-red-600 dark:text-red-400"}`}>
              {formatCurrency(netWorth)}
            </p>
          </div>
          {paths && (
            <svg className="w-[120px] h-10 shrink-0" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">
              <path d={paths.area} fill={stroke} fillOpacity="0.12" />
              <path d={paths.line} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </svg>
          )}
        </div>
        <dl className="mt-2 space-y-1 text-sm min-h-0 overflow-hidden">
          {accounts.map((a) => (
            <div key={a.id} className="flex items-center gap-2">
              <dt className="text-muted truncate">{a.name}</dt>
              <dd className={`ml-auto pl-3 font-medium whitespace-nowrap ${a.balance < 0 ? "text-red-600 dark:text-red-400" : "text-app"}`}>
                {formatCurrency(a.balance)}
              </dd>
            </div>
          ))}
        </dl>
        <button type="button" className="mt-auto pt-1 text-xs font-medium text-cyan-600 hover:underline self-start" onClick={() => navigate("/accounts")}>
          {t("allAccounts")} →
        </button>
      </div>
    </Card>
  );
}
