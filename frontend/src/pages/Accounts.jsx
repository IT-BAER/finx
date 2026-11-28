import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "../hooks/useTranslation";
import { useSharing } from "../contexts/SharingContext";
import { accountAPI } from "../services/api.jsx";
import Button from "../components/Button";
import Dropdown from "../components/Dropdown";
import Input from "../components/Input";
import Modal from "../components/Modal.jsx";
import { AnimatedPage, AnimatedSection } from "../components/AnimatedPage";
import { splitAccounts, moveInOrder, archivePatch, sparklinePaths } from "../utils/accountsView";

const ACCOUNT_TYPES = ["cash", "bank", "card", "savings", "loan", "other"];
const typeKey = (type) => `accountType${type.charAt(0).toUpperCase()}${type.slice(1)}`;

/** Parses a user-typed amount; accepts "," or "." as the decimal separator. */
const parseAmount = (text) => {
  const s = String(text ?? "").trim().replace(/\s/g, "");
  if (!s) return null;
  const normalized = s.includes(",") && !s.includes(".") ? s.replace(",", ".") : s.replace(/,/g, "");
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
};

export function NetWorthSparkline({ values, className = "" }) {
  const paths = sparklinePaths(values);
  if (!paths) return null;
  const up = values[values.length - 1] >= values[0];
  const stroke = up ? "#10b981" : "#ef4444";
  return (
    <svg className={className} width="100%" height="40" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">
      <path d={paths.area} fill={stroke} fillOpacity="0.12" />
      <path d={paths.line} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Accounts = () => {
  const { t, formatCurrency } = useTranslation();
  const { sharedWithMe = [] } = useSharing();
  const [balances, setBalances] = useState([]);
  const [netWorth, setNetWorth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reordering, setReordering] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [askKeep, setAskKeep] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [bal, nw] = await Promise.all([accountAPI.getBalances(), accountAPI.getNetWorth(12)]);
      setBalances(bal.data?.balances || []);
      setNetWorth(nw.data || null);
    } catch (err) {
      console.error("Failed to load accounts:", err);
      window.toastWithHaptic.error(t("failedToLoadData") || "Failed to load data");
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const { active, shared, archived } = useMemo(() => splitAccounts(balances), [balances]);

  const ownerName = (ownerUserId) => {
    const p = sharedWithMe.find((s) => String(s.owner_user_id) === String(ownerUserId));
    if (!p) return "";
    return `${p.owner_first_name || ""} ${p.owner_last_name || ""}`.trim() || p.owner_email || "";
  };

  const move = async (index, dir) => {
    const current = active.map((a) => a.id);
    const ids = moveInOrder(current, index, dir);
    if (ids === current) return;
    const ownArchived = archived.filter((a) => !a.isShared).map((a) => a.id);
    const order = [...ids, ...ownArchived];
    const pos = new Map(order.map((id, i) => [id, i]));
    setBalances((rows) => rows.map((r) => (pos.has(r.id) ? { ...r, sortOrder: pos.get(r.id) } : r)));
    try {
      await accountAPI.reorder(order);
    } catch (err) {
      console.error("Failed to reorder accounts:", err);
      window.toastWithHaptic.error(err.response?.data?.message || t("failedToUpdate") || "Failed to update");
      load();
    }
  };

  const openEdit = (account) => {
    setEditing(account);
    setForm({
      accountType: account.accountType || "bank",
      currentBalance: String(account.balance ?? 0),
      include: account.includeInNetWorth !== false,
      archived: account.isArchived === true,
    });
  };

  const closeEdit = () => {
    setEditing(null);
    setForm(null);
    setAskKeep(false);
  };

  const save = async (keep) => {
    if (!editing || !form) return;
    const body = {};
    if (form.accountType !== editing.accountType) body.account_type = form.accountType;
    if (form.include !== (editing.includeInNetWorth !== false)) body.include_in_net_worth = form.include;
    if (!editing.isSynced) {
      const current = parseAmount(form.currentBalance);
      if (current === null) {
        window.toastWithHaptic.error(t("invalidAmount") || "Invalid amount");
        return;
      }
      if (Math.round(current * 100) !== Math.round((Number(editing.balance) || 0) * 100)) body.current_balance = current;
    }
    if (form.archived !== (editing.isArchived === true)) {
      const res = archivePatch({ balance: body.current_balance ?? editing.balance }, form.archived, keep);
      if (res.ask) {
        setAskKeep(true);
        return;
      }
      Object.assign(body, res.patch);
      if (form.archived && keep === true) body.include_in_net_worth = form.include;
    }
    setAskKeep(false);
    if (Object.keys(body).length === 0) {
      closeEdit();
      return;
    }
    setSaving(true);
    try {
      await accountAPI.update(editing.id, body);
      window.toastWithHaptic.success(t("accountSaved"));
      closeEdit();
      await load();
    } catch (err) {
      console.error("Failed to save account:", err);
      const synced = err.response?.data?.code === "SYNCED_BALANCE";
      window.toastWithHaptic.error(
        synced ? t("syncedBalanceNote") : err.response?.data?.message || t("failedToUpdate") || "Failed to update",
      );
    } finally {
      setSaving(false);
    }
  };

  const row = (a, { index, editable, showOwner }) => (
    <div key={a.id} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line last:border-b-0">
      <button
        type="button"
        className={`flex-1 min-w-0 text-left ${editable ? "cursor-pointer" : "cursor-default"}`}
        onClick={() => editable && !reordering && openEdit(a)}
        disabled={!editable || reordering}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-medium text-app truncate">{a.name}</span>
          {a.isSynced && <span className="badge text-xs">{t("syncedBadge")}</span>}
        </div>
        <div className="text-xs text-muted">
          {t(typeKey(a.accountType || "bank"))}
          {showOwner && ownerName(a.ownerUserId) ? ` · ${t("accountOwner")}: ${ownerName(a.ownerUserId)}` : ""}
        </div>
      </button>
      <span className={`font-semibold whitespace-nowrap ${a.balance < 0 ? "text-red-600 dark:text-red-400" : "text-app"}`}>
        {formatCurrency(a.balance)}
      </span>
      {reordering && index !== undefined && (
        <div className="flex gap-1">
          <button type="button" className="p-1.5 rounded-md text-muted hover:text-cyan-500 disabled:opacity-30" onClick={() => move(index, -1)} disabled={index === 0} title={t("moveUp")} aria-label={t("moveUp")}>↑</button>
          <button type="button" className="p-1.5 rounded-md text-muted hover:text-cyan-500 disabled:opacity-30" onClick={() => move(index, 1)} disabled={index === active.length - 1} title={t("moveDown")} aria-label={t("moveDown")}>↓</button>
        </div>
      )}
    </div>
  );

  const trendValues = (netWorth?.trend || []).map((p) => Number(p.value) || 0);

  return (
    <AnimatedPage>
      <div className="container mx-auto px-4 pt-4 md:pt-0 pb-4 min-h-0 max-w-3xl">
        <h1 className="display-2 leading-none mb-8">{t("accountsTitle")}</h1>
        <AnimatedSection delay={0.1}>
          <div className="card mb-6">
            <div className="card-body">
              <p className="text-xs font-medium uppercase tracking-wider text-muted mb-1">{t("netWorth")}</p>
              <p className={`text-3xl font-bold ${(netWorth?.netWorth || 0) < 0 ? "text-red-600 dark:text-red-400" : "text-app"}`}>
                {formatCurrency(netWorth?.netWorth || 0)}
              </p>
              {trendValues.length > 1 && (
                <div className="mt-3">
                  <NetWorthSparkline values={trendValues} />
                  <p className="text-xs text-muted mt-1">{t("netWorthTrend")}</p>
                </div>
              )}
            </div>
          </div>

          <div className="card mb-6">
            <div className="card-body">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold">{t("accountsTitle")}</h2>
                {active.length > 1 && (
                  <Button variant="secondary" size="sm" onClick={() => setReordering((r) => !r)}>
                    {reordering ? t("reorderDone") : t("reorderAccounts")}
                  </Button>
                )}
              </div>
              {loading ? (
                <div className="p-8 text-center text-muted">{t("loading") || "Loading..."}</div>
              ) : active.length === 0 ? (
                <div className="p-8 text-center text-muted">{t("noAccounts")}</div>
              ) : (
                <div className="rounded-lg border border-line overflow-hidden">
                  {active.map((a, i) => row(a, { index: i, editable: true }))}
                </div>
              )}
            </div>
          </div>

          {shared.length > 0 && (
            <div className="card mb-6">
              <div className="card-body">
                <h2 className="text-xl font-semibold mb-4">{t("sharedWithYou")}</h2>
                <div className="rounded-lg border border-line overflow-hidden">
                  {shared.map((a) => row(a, { editable: false, showOwner: true }))}
                </div>
              </div>
            </div>
          )}

          {archived.length > 0 && (
            <div className="card mb-6">
              <div className="card-body">
                <button type="button" className="w-full flex items-center justify-between text-left" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
                  <h2 className="text-xl font-semibold">{t("archivedAccounts")} ({archived.length})</h2>
                  <span className="text-muted">{showArchived ? "▲" : "▼"}</span>
                </button>
                {showArchived && (
                  <div className="rounded-lg border border-line overflow-hidden mt-4">
                    {archived.map((a) => row(a, { editable: !a.isShared, showOwner: a.isShared }))}
                  </div>
                )}
              </div>
            </div>
          )}
        </AnimatedSection>

        <Modal show={!!editing && !askKeep} onClose={closeEdit} title={editing ? `${t("editAccount")}: ${editing.name}` : ""} onConfirm={() => !saving && save()} confirmText={t("save") || "Save"}>
          {form && editing && (
            <div className="space-y-4 text-left">
              <Dropdown
                id="account_type"
                label={t("accountType")}
                value={form.accountType}
                onChange={(e) => setForm({ ...form, accountType: e.target.value })}
                options={ACCOUNT_TYPES.map((type) => ({ value: type, label: t(typeKey(type)) }))}
              />
              <div>
                <Input
                  type="text"
                  inputMode="decimal"
                  id="current_balance"
                  label={t("currentBalance")}
                  value={form.currentBalance}
                  onChange={(e) => setForm({ ...form, currentBalance: e.target.value })}
                  disabled={editing.isSynced}
                />
                {editing.isSynced ? (
                  <p className="text-xs text-muted mt-1">{t("syncedBalanceNote")}</p>
                ) : (
                  <p className="text-xs text-muted mt-1">
                    {t("openingBalance")}: {formatCurrency(editing.openingBalance || 0)}
                  </p>
                )}
              </div>
              <label className="flex items-center gap-3">
                <input type="checkbox" checked={form.include} onChange={(e) => setForm({ ...form, include: e.target.checked })} />
                <span>{t("includeInNetWorth")}</span>
              </label>
              <label className="flex items-center gap-3">
                <input type="checkbox" checked={form.archived} onChange={(e) => setForm({ ...form, archived: e.target.checked })} />
                <span>{t("archiveAccount")}</span>
              </label>
            </div>
          )}
        </Modal>

        <Modal show={askKeep} onClose={() => setAskKeep(false)} title={t("keepInNetWorthTitle")} onConfirm={() => save(true)} confirmText={t("keepInNetWorthYes")}>
          <p className="mb-4">{t("keepInNetWorthBody")}</p>
          <Button variant="secondary" onClick={() => save(false)}>{t("keepInNetWorthNo")}</Button>
        </Modal>
      </div>
    </AnimatedPage>
  );
};

export default Accounts;
