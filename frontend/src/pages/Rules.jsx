import { useState, useEffect, useCallback, useMemo } from "react";
import { useTranslation } from "../hooks/useTranslation";
import { useCategories } from "../hooks/useQueries";
import { merchantRuleAPI } from "../services/api.jsx";
import Button from "../components/Button";
import Dropdown from "../components/Dropdown";
import Input from "../components/Input";
import Modal from "../components/Modal.jsx";
import { AnimatedPage, AnimatedSection } from "../components/AnimatedPage";
import { groupedCategoryOptions, categoryLabel } from "../utils/categoryTree";
import { chunkIds, filterRules } from "../utils/ruleApply";

const EMPTY_FORM = { key: "", category_id: "", type: "" };

const Rules = () => {
  const { t, formatCurrency, formatDate } = useTranslation();
  const { data: categoriesData } = useCategories();
  const categories = useMemo(
    () => (Array.isArray(categoriesData) ? categoriesData : categoriesData?.categories || []),
    [categoriesData],
  );
  const categoryNames = useMemo(
    () => new Map(categories.map((c) => [c.id, categoryLabel(c, categories)])),
    [categories],
  );

  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | rule
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleting, setDeleting] = useState(null);
  const [applyRule, setApplyRule] = useState(null);
  const [preview, setPreview] = useState(null); // {count, matches, truncated}
  const [selected, setSelected] = useState(new Set());
  const [busy, setBusy] = useState(false);

  const errorText = (err) => err.response?.data?.message || t("failedToLoadData") || "Something went wrong";

  const load = useCallback(async () => {
    try {
      const res = await merchantRuleAPI.getAll();
      setRules(res.data?.rules || []);
    } catch (err) {
      console.error("Failed to load rules:", err);
      window.toastWithHaptic.error(errorText(err));
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => filterRules(rules, query, categoryNames), [rules, query, categoryNames]);

  const openEdit = (rule) => {
    setEditing(rule || "new");
    setForm(
      rule
        ? { key: rule.merchant_normalized, category_id: rule.category_id ? String(rule.category_id) : "", type: rule.type || "" }
        : EMPTY_FORM,
    );
  };

  const save = async () => {
    const key = form.key.trim().toLowerCase();
    if (!key) return;
    const isNew = editing === "new";
    if (isNew && rules.some((r) => r.merchant_normalized === key)) {
      window.toastWithHaptic.error(t("ruleKeywordInUse"));
      return;
    }
    const prev = isNew ? null : editing;
    setBusy(true);
    try {
      // PUT replaces the whole rule: keep the account names an existing rule carries.
      await merchantRuleAPI.upsert(key, {
        category_id: form.category_id ? Number(form.category_id) : null,
        source_name: prev?.source_name ?? null,
        target_name: prev?.target_name ?? null,
        type: form.type || null,
      });
      window.toastWithHaptic.success(t("ruleSaved"));
      setEditing(null);
      await load();
    } catch (err) {
      console.error("Failed to save rule:", err);
      window.toastWithHaptic.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await merchantRuleAPI.delete(deleting.merchant_normalized);
      window.toastWithHaptic.success(t("ruleDeleted"));
      setDeleting(null);
      await load();
    } catch (err) {
      console.error("Failed to delete rule:", err);
      window.toastWithHaptic.error(errorText(err));
    }
  };

  const openApply = async (rule) => {
    if (!rule.category_id) {
      window.toastWithHaptic.error(t("ruleNeedsCategory"));
      return;
    }
    setApplyRule(rule);
    setPreview(null);
    try {
      const res = await merchantRuleAPI.preview(rule.merchant_normalized);
      const data = res.data || { count: 0, matches: [], truncated: false };
      setPreview(data);
      setSelected(new Set((data.matches || []).map((m) => m.id)));
    } catch (err) {
      console.error("Failed to preview rule:", err);
      window.toastWithHaptic.error(errorText(err));
      setApplyRule(null);
    }
  };

  const toggle = (id) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const apply = async () => {
    if (!applyRule || selected.size === 0 || busy) return;
    setBusy(true);
    let updated = 0;
    try {
      for (const chunk of chunkIds([...selected])) {
        const res = await merchantRuleAPI.bulkCategory(chunk, applyRule.category_id);
        updated += Number(res.data?.updated) || 0;
      }
      window.toastWithHaptic.success(t("updatedCount", { count: updated }));
      setApplyRule(null);
      setPreview(null);
    } catch (err) {
      console.error("Failed to apply rule:", err);
      if (updated > 0) window.toastWithHaptic.success(t("updatedCount", { count: updated }));
      window.toastWithHaptic.error(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const typeLabel = (type) => (type === "expense" ? t("expense") : type === "income" ? t("income") : t("ruleTypeAny"));

  return (
    <AnimatedPage>
      <div className="container mx-auto px-4 pt-4 md:pt-0 pb-4 min-h-0 max-w-3xl">
        <h1 className="display-2 leading-none mb-8">{t("rulesTitle")}</h1>
        <AnimatedSection delay={0.1}>
          <div className="card">
            <div className="card-body">
              <div className="flex gap-2 mb-4">
                <div className="flex-1">
                  <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchRules")} aria-label={t("searchRules")} />
                </div>
                <Button variant="primary" onClick={() => openEdit(null)} haptic="tap">
                  {t("addRule")}
                </Button>
              </div>
              {loading ? (
                <div className="p-8 text-center text-muted">{t("loading") || "Loading..."}</div>
              ) : visible.length === 0 ? (
                <div className="p-8 text-center text-muted">{t("noRules")}</div>
              ) : (
                <div className="rounded-lg border border-line overflow-hidden">
                  {visible.map((r) => (
                    <div key={r.merchant_normalized} className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line last:border-b-0">
                      <button type="button" className="flex-1 min-w-0 text-left" onClick={() => openEdit(r)}>
                        <div className="font-medium text-app truncate">{r.merchant_normalized}</div>
                        <div className="text-xs text-muted truncate">
                          {r.category_id ? categoryNames.get(r.category_id) || "" : "-"} · {typeLabel(r.type)}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        {r.category_id && (
                          <Button variant="secondary" size="sm" onClick={() => openApply(r)}>
                            {t("applyToPast")}
                          </Button>
                        )}
                        <button type="button" onClick={() => setDeleting(r)} className="p-1.5 rounded-md text-muted hover:text-red-500 hover:bg-red-500/10" title={t("delete") || "Delete"} aria-label={t("delete") || "Delete"}>
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </AnimatedSection>

        <Modal show={!!editing} onClose={() => setEditing(null)} title={editing === "new" ? t("addRule") : t("editRule")} onConfirm={() => !busy && save()} confirmText={t("save") || "Save"}>
          <div className="space-y-4 text-left">
            <Input
              type="text"
              id="rule_keyword"
              label={t("ruleKeyword")}
              value={form.key}
              maxLength={100}
              onChange={(e) => setForm({ ...form, key: e.target.value })}
              disabled={editing !== "new"}
            />
            <Dropdown
              id="rule_category"
              label={t("category")}
              value={form.category_id}
              onChange={(e) => setForm({ ...form, category_id: e.target.value })}
              options={[{ value: "", label: "-" }, ...groupedCategoryOptions(categories).map((o) => ({ value: String(o.id), label: o.label }))]}
            />
            <Dropdown
              id="rule_type"
              label={t("ruleAppliesTo")}
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value })}
              options={[
                { value: "", label: t("ruleTypeAny") },
                { value: "expense", label: t("expense") },
                { value: "income", label: t("income") },
              ]}
            />
          </div>
        </Modal>

        <Modal show={!!deleting} onClose={() => setDeleting(null)} title={t("pleaseConfirm") || "Please Confirm"} onConfirm={remove} confirmText={t("delete") || "Delete"}>
          <p>
            {t("areYouSureDelete") || "Are you sure you want to delete"} <strong>{deleting?.merchant_normalized}</strong>?
          </p>
        </Modal>

        <Modal
          show={!!applyRule}
          onClose={() => !busy && setApplyRule(null)}
          title={`${t("applyToPast")}: ${applyRule?.merchant_normalized || ""} → ${applyRule ? categoryNames.get(applyRule.category_id) || "" : ""}`}
          onConfirm={preview?.matches?.length ? apply : undefined}
          confirmText={t("applyToCount", { count: selected.size })}
        >
          {!preview ? (
            <div className="p-6 text-center text-muted">{t("loading") || "Loading..."}</div>
          ) : preview.matches.length === 0 ? (
            <p className="p-4 text-center text-muted">{t("applyPreviewEmpty")}</p>
          ) : (
            <div className="text-left">
              <div className="flex gap-2 mb-3">
                <Button variant="secondary" size="sm" onClick={() => setSelected(new Set(preview.matches.map((m) => m.id)))}>
                  {t("selectAll")}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setSelected(new Set())}>
                  {t("selectNone")}
                </Button>
              </div>
              {preview.truncated && <p className="text-xs text-muted mb-2">{t("previewTruncated")}</p>}
              <div className="max-h-80 overflow-y-auto rounded-lg border border-line">
                {preview.matches.map((m) => (
                  <label key={m.id} className="flex items-center gap-3 px-3 py-2 border-b border-line last:border-b-0 cursor-pointer">
                    <input type="checkbox" checked={selected.has(m.id)} onChange={() => toggle(m.id)} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-app truncate">{m.counterparty || m.description || "-"}</div>
                      <div className="text-xs text-muted truncate">
                        {formatDate ? formatDate(m.date) : String(m.date).slice(0, 10)} · {m.category_name || t("uncategorized") || "Uncategorized"}
                      </div>
                    </div>
                    <span className="text-sm font-medium whitespace-nowrap">{formatCurrency(Number(m.amount) || 0)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
        </Modal>
      </div>
    </AnimatedPage>
  );
};

export default Rules;
