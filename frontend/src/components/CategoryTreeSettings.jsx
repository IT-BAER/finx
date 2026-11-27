import { useState, useEffect, useCallback } from "react";
import { categoryAPI } from "../services/api.jsx";
import { useTranslation } from "../hooks/useTranslation";
import { buildTree, parentChoices } from "../utils/categoryTree";
import { queryClient, queryKeys } from "../lib/queryClient";

// Per-user category tree (one level): children indented under their parent, each row can move
// under another top-level category or back to the top level (PUT /categories/:id/parent).
const CategoryTreeSettings = () => {
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await categoryAPI.getAll();
      setItems(res.data?.categories || []);
    } catch (err) {
      console.error("Failed to load categories:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const displayItems = buildTree(items).flatMap((p) => [{ ...p, depth: 0 }, ...p.children.map((c) => ({ ...c, depth: 1 }))]);

  const parentErrorText = (err) => {
    const code = err.response?.data?.code;
    if (code === "CATEGORY_DEPTH") return t("categoryDepthError");
    if (code === "CATEGORY_SELF") return t("categorySelfError");
    return err.response?.data?.message || t("failedToUpdate") || "Failed to update";
  };

  const changeParent = async (item, parentId) => {
    setSubmitting(true);
    try {
      await categoryAPI.setParent(item.id, parentId === "" ? null : Number(parentId));
      queryClient.invalidateQueries({ queryKey: queryKeys.categoriesList() });
      await loadItems();
      window.toastWithHaptic.success(t("itemUpdated") || "Item updated");
    } catch (err) {
      console.error("Failed to set parent category:", err);
      window.toastWithHaptic.error(parentErrorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-6"><div className="spinner"></div></div>;
  }

  return (
    <div className="rounded-lg overflow-hidden border border-line max-h-80 overflow-y-auto scrollbar-thin-modern">
      {displayItems.map((item) => (
        <div key={item.id} className="flex items-center justify-between gap-2 px-3 py-2 border-b border-line last:border-b-0">
          <span className={`text-sm text-app truncate ${item.depth ? "pl-6" : ""}`}>
            {item.depth ? "└ " : ""}
            {item.name}
          </span>
          <select
            aria-label={t("moveUnder")}
            title={t("moveUnder")}
            className="form-select text-xs w-auto max-w-[9rem]"
            value={item.parent_id != null && item.depth ? String(item.parent_id) : ""}
            disabled={submitting}
            onChange={(e) => changeParent(item, e.target.value)}
          >
            <option value="">{item.depth ? t("makeTopLevel") : t("topLevel")}</option>
            {(item.depth
              ? parentChoices({ ...item, parent_id: null }, items.map((c) => (c.id === item.id ? { ...c, parent_id: null } : c)))
              : parentChoices(item, items)
            ).map((p) => (
              <option key={p.id} value={String(p.id)}>
                {t("moveUnder")}: {p.name}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
};

export default CategoryTreeSettings;
