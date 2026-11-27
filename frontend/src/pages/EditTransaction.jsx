import { groupedCategoryOptions } from "../utils/categoryTree";
import { useState, useEffect, useMemo } from "react";
import "../utils/haptics.js";
import { useNavigate, useParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import offlineAPI from "../services/offlineAPI.js";
import { recurringTransactionAPI } from "../services/api.jsx";
import { useTranslation } from "../hooks/useTranslation";
import { useCategories, useSources, useTargets, useTransaction } from "../hooks/useQueries";
import { queryKeys } from "../lib/queryClient";
import Dropdown from "../components/Dropdown.jsx";
import DropdownWithInput from "../components/DropdownWithInput.jsx";
import Button from "../components/Button";
import Icon from "../components/Icon.jsx";
import Input from "../components/Input";
import Modal from "../components/Modal";
import { motion } from "framer-motion";
import { AnimatedPage, AnimatedSection } from "../components/AnimatedPage";

import Card from "../components/Card";
import { buildTxnPayload, formFromTxn } from "../utils/txnPayload";
const EditTransaction = () => {
  const { id } = useParams();
  const queryClient = useQueryClient();
  
  // React Query hooks for data fetching
  const { data: categoriesData = [] } = useCategories();
  const { data: sourcesData = [] } = useSources();
  const { data: targetsData = [] } = useTargets();
  const { data: transactionData } = useTransaction(id);
  
  // Normalize categories to array of {id, name}
  const categories = useMemo(() => {
    let arr = [];
    if (Array.isArray(categoriesData)) {
      arr = categoriesData;
    } else if (categoriesData?.categories) {
      arr = categoriesData.categories;
    } else if (categoriesData?.data?.categories) {
      arr = categoriesData.data.categories;
    } else if (categoriesData?.data) {
      arr = categoriesData.data;
    }
    return arr;
  }, [categoriesData]);
  
  // Normalize sources to array of strings
  const sources = useMemo(() => {
    let arr = [];
    if (Array.isArray(sourcesData)) {
      arr = sourcesData;
    } else if (sourcesData?.sources) {
      arr = sourcesData.sources;
    } else if (sourcesData?.data?.sources) {
      arr = sourcesData.data.sources;
    } else if (sourcesData?.data) {
      arr = sourcesData.data;
    }
    return arr.map((s) => (typeof s === "string" ? s : s?.name)).filter(Boolean);
  }, [sourcesData]);
  
  // Normalize targets to array of strings
  const targets = useMemo(() => {
    let arr = [];
    if (Array.isArray(targetsData)) {
      arr = targetsData;
    } else if (targetsData?.targets) {
      arr = targetsData.targets;
    } else if (targetsData?.data?.targets) {
      arr = targetsData.data.targets;
    } else if (targetsData?.data) {
      arr = targetsData.data;
    }
    return arr.map((t) => (typeof t === "string" ? t : t?.name)).filter(Boolean);
  }, [targetsData]);
  const [formData, setFormData] = useState({
    category_id: "",
    category: "",
    amount: "",
    type: "expense",
    description: "",
    source: "",
    target: "",
    date: "",
    // Recurring transaction fields
    isRecurring: false,
    recurrence_type: "monthly",
    recurrence_interval: 1,
    end_date: "",
    max_occurrences: "",
    exclude_from_reports: false,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const navigate = useNavigate();
  const { t, language, formatCurrency } = useTranslation();

  // Populate formData when transaction data is loaded
  useEffect(() => {
    if (!transactionData) return;
    
    const transaction = transactionData;
    
    // Handle date properly to avoid timezone issues
    let formattedDate = "";
    if (typeof transaction.date === "string" && transaction.date.match(/^\d{4}-\d{2}-\d{2}$/)) {
      formattedDate = transaction.date;
    } else if (typeof transaction.date === "string") {
      const dateObj = new Date(transaction.date);
      formattedDate =
        dateObj.getFullYear() + "-" +
        String(dateObj.getMonth() + 1).padStart(2, "0") + "-" +
        String(dateObj.getDate()).padStart(2, "0");
    } else if (transaction.date instanceof Date) {
      formattedDate =
        transaction.date.getFullYear() + "-" +
        String(transaction.date.getMonth() + 1).padStart(2, "0") + "-" +
        String(transaction.date.getDate()).padStart(2, "0");
    }

    setFormData({
      ...formFromTxn(transaction),
      amount: transaction.amount ? String(transaction.amount) : "",
      description: transaction.description || "",
      date: formattedDate,
      isRecurring: !!transaction.recurring,
      recurring_id: transaction.recurring?.id || transaction.recurring_id || null,
      recurrence_type: transaction.recurring?.recurrence_type || "monthly",
      recurrence_interval: transaction.recurring?.recurrence_interval || 1,
      end_date: transaction.recurring?.end_date 
        ? (() => {
            const dateStr = transaction.recurring.end_date;
            if (typeof dateStr === "string" && dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
              return dateStr;
            }
            const dateObj = new Date(dateStr);
            return dateObj.getFullYear() + "-" +
              String(dateObj.getMonth() + 1).padStart(2, "0") + "-" +
              String(dateObj.getDate()).padStart(2, "0");
          })()
        : "",
      max_occurrences: transaction.recurring?.max_occurrences ? String(transaction.recurring.max_occurrences) : "",
    });
  }, [transactionData]);

  const handleDelete = async () => {
    try {
      const result = await offlineAPI.deleteTransaction(id);
      if (result.queued) {
        window.toastWithHaptic.info(t("changesQueuedOffline"));
      } else {
        window.toastWithHaptic.success(t("transactionDeleted"));
      }
      window.dispatchEvent(new CustomEvent("transactionDeleted", { detail: { id } }));
      navigate("/transactions");
    } catch (err) {
      window.toastWithHaptic.error(t("failedToDeleteTransaction"));
      console.error("Error deleting transaction:", err);
    } finally {
      setShowDeleteModal(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    // When switching type to income clear category and category_id; otherwise keep values
    if (name === "type") {
      if (value === "transfer") {
        setFormData({ ...formData, type: value, category: "", category_id: "", exclude_from_reports: false });
      } else if (value === "income") {
        setFormData({ ...formData, type: value, category: "", category_id: "" });
      } else {
        setFormData({ ...formData, type: value });
      }
      return;
    }
    setFormData({ ...formData, [name]: value });
  };

    const handleSubmit = async (e) => {
      e.preventDefault();
      setLoading(true);
      setError("");
    
  // Validation
  const catTrim = String(formData.category || "").trim();
  const srcTrim = String(formData.source || "").trim();
  const tgtTrim = String(formData.target || "").trim();
  const isTransferType = formData.type === "transfer";
  if (isTransferType) {
    const transferError = !srcTrim || !tgtTrim
      ? t("transferAccountsRequired")
      : srcTrim.toLowerCase() === tgtTrim.toLowerCase()
        ? t("transferSameAccount")
        : "";
    if (transferError) {
      setError(transferError);
      window.toastWithHaptic?.error(transferError);
      setLoading(false);
      return;
    }
  }
  if ((formData.type === "expense" && !catTrim) || !formData.amount || !formData.date || (formData.type === "income" && !String(formData.description || "").trim())) {
        setError(t("pleaseFillAllRequiredFields"));
        setLoading(false);
        return;
      }

      // For expenses, source is required
  if (formData.type === "expense" && !srcTrim) {
        setError(t("pleaseProvideSource") || t("pleaseFillAllRequiredFields"));
        setLoading(false);
        return;
      }

      // For income, target is required
  if (formData.type === "income" && !tgtTrim) {
        setError(t("pleaseProvideTarget") || t("pleaseFillAllRequiredFields"));
        setLoading(false);
        return;
      }
    
      if (isNaN(formData.amount) || parseFloat(formData.amount) <= 0) {
        setError(t("pleaseEnterValidAmount"));
        setLoading(false);
        return;
      }
    
      try {
        // Default empty target to localized "Misc"
        const defaultTarget = t("misc");
        
        const dataToSend = buildTxnPayload(formData, defaultTarget);

        // First, update the base transaction
        const result = await offlineAPI.updateTransaction(id, dataToSend);
        if (result.queued) {
          window.toastWithHaptic.info(t("changesQueuedOffline"));
        } else if (result) {
          window.toastWithHaptic.success(t("transactionUpdatedSuccess"));
        }
    
        const recurringData = {
          title:
            formData.description ||
            (isTransferType
              ? `${t("transfer")} - ${srcTrim} \u2192 ${tgtTrim}`
              : `${formData.type === "income" ? t("income") : t("expense")} - ${formData.category}`),
          amount: parseFloat(formData.amount),
          type: formData.type,
          category_id:
            formData.type !== "expense"
              ? null
              : categories.find((c) => String(c.name || "").trim().toLowerCase() === String(formData.category || "").trim().toLowerCase())?.id || null,
          // Use the same field mapping as dataToSend for consistency
          source: String(dataToSend.source || "").trim() || null,
          target: String(dataToSend.target || "").trim() || null,
          description: formData.description || null,
          recurrence_type: formData.recurrence_type,
          recurrence_interval: parseInt(formData.recurrence_interval) || 1,
          start_date: formData.date,
          end_date: formData.end_date || null,
          max_occurrences: formData.max_occurrences
            ? parseInt(formData.max_occurrences)
            : null,
        transaction_id: id,
        };

      if (formData.isRecurring) {
        if (formData.recurring_id) {
          // Update existing recurring transaction
          await recurringTransactionAPI.update(
            formData.recurring_id,
            recurringData,
          );
          window.toastWithHaptic.success(t("recurringTransactionUpdated"));
        } else {
          // Create new recurring transaction
          await recurringTransactionAPI.create(recurringData);
          window.toastWithHaptic.success(t("recurringTransactionCreated"));
        }
      } else if (formData.recurring_id) {
        // If it was recurring, but now it's not, delete the recurring transaction
        await recurringTransactionAPI.delete(formData.recurring_id);
        window.toastWithHaptic.success(t("recurringTransactionRemoved"));
      }

      // Invalidate RQ cache for this transaction so reopening always fetches fresh data
      queryClient.invalidateQueries({ queryKey: queryKeys.transactionDetail(id) });
      queryClient.invalidateQueries({ queryKey: queryKeys.transactions });
      // Dispatch a custom event to notify the Transactions page to refresh
      window.dispatchEvent(new CustomEvent("transactionUpdated"));
      navigate("/transactions");
    } catch (err) {
      const errorMessage =
        err.response?.data?.message || t("failedToUpdateTransaction");
      window.toastWithHaptic.error(errorMessage);
      console.error("Error saving transaction:", err);
    } finally {
      setLoading(false);
    }
  };

  const isTransferForm = formData.type === "transfer";

  return (
    <AnimatedPage>
    <div className="container mx-auto px-4 pt-0 pb-8 sm:pb-8 min-h-0">
      <motion.div 
        className="flex justify-between items-center mb-8"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.1 }}
      >
        <h1 className="display-2 leading-none">{t("editTransactionTitle")}</h1>
        <div className="flex items-center gap-2">
          {/* Mobile: Circled Icon */}
          <div className="md:hidden">
            <motion.div
              className="icon-circle active:scale-95"
              onClick={() => {
                // Remove haptic feedback - only notifications and "+" button should have haptic
                navigate("/transactions");
              }}
              whileTap={{ scale: 0.85 }}
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
            >
              <img
                src="/icons/back.svg"
                alt=""
                className="w-8 h-8 icon-tint-accent"
              />
            </motion.div>
          </div>

          {/* Desktop: Regular Button */}
            <div className="hidden md:block">
            <Button
              variant="secondary"
              onClick={() => navigate("/transactions")}
              icon={
                <Icon src="/icons/back.svg" size="md" variant="accent" className="icon-md" />
              }
            >
              {t("back")}
            </Button>
          </div>
        </div>
      </motion.div>

      {error && <div className="alert alert-error mb-6">{error}</div>}

      <AnimatedSection delay={0.2}>
      <Card>
        <div className="card-body">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="form-group md:col-span-2">
                <label htmlFor="type" className="form-label">
                  {t("type")} *
                </label>
                <div className="grid grid-cols-3 gap-2 sm:gap-4">
                  <label
                    className={`flex items-center justify-center p-4 rounded-lg border cursor-pointer transition-all duration-200 ${formData.type === "income" ? "border-green-500 bg-green-50 dark:bg-green-900/20" : "border-line hover:border-muted"}`}
                  >
                    <input
                      type="radio"
                      name="type"
                      value="income"
                      checked={formData.type === "income"}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <div className="flex items-center">
                      <svg
                        className="w-5 h-5 text-green-500 mr-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        ></path>
                      </svg>
                      <span className="font-medium">{t("income")}</span>
                    </div>
                  </label>
                  <label
                    className={`flex items-center justify-center p-4 rounded-lg border cursor-pointer transition-all duration-200 ${formData.type === "expense" ? "border-red-500 bg-red-50 dark:bg-red-900/20" : "border-line hover:border-muted"}`}
                  >
                    <input
                      type="radio"
                      name="type"
                      value="expense"
                      checked={formData.type === "expense"}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <div className="flex items-center">
                      <svg
                        className="w-5 h-5 text-red-500 mr-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        ></path>
                      </svg>
                      <span className="font-medium">{t("expense")}</span>
                    </div>
                  </label>
                  <label
                    className={`flex items-center justify-center p-4 rounded-lg border cursor-pointer transition-all duration-200 ${formData.type === "transfer" ? "border-accent bg-accent/10" : "border-line hover:border-line "}`}
                  >
                    <input
                      type="radio"
                      name="type"
                      value="transfer"
                      checked={formData.type === "transfer"}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    <div className="flex items-center">
                      <svg
                        className="w-5 h-5 text-accent mr-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"
                        ></path>
                      </svg>
                      <span className="font-medium">{t("transfer")}</span>
                    </div>
                  </label>
                </div>
              </div>

              <div className="form-group">
                <Input
                  type="date"
                  id="date"
                  name="date"
                  label={t("date")}
                  value={formData.date}
                  onChange={handleChange}
                  required
                />
              </div>

              {formData.type === "expense" && (
              <div className="form-group">
                <DropdownWithInput
                  id="category"
                  name="category"
                  label={t("category")}
                  required={true}
                  options={groupedCategoryOptions(categories).map((o) => o.name).filter(Boolean)}
                  optionLabel={(name) => groupedCategoryOptions(categories).find((o) => o.name === name)?.label ?? name}
                  value={formData.category || ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next !== formData.category) {
                      setFormData({ ...formData, category: next });
                    }
                  }}
                  onCreate={async (name) => {
                    try {
                      const trimmed = String(name || "").trim();
                      if (!trimmed) return;
                      if (!categories.some((c) => String(c.name || "").trim().toLowerCase() === trimmed.toLowerCase())) {
                        setCategories([
                          ...categories,
                          { id: Date.now(), name: trimmed },
                        ]);
                      }
                      if (trimmed !== formData.category) {
                        setFormData({ ...formData, category: trimmed });
                      }
                    } catch (err) {
                      console.error("Error creating category:", err);
                    }
                  }}
                  placeholder={t("selectCategory")}
                />
              </div>
              )}

              <div className="form-group">
                <label htmlFor="amount" className="form-label">
                  {t("amount")} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                    <span className="text-muted sm:text-sm">
                      {t("currencySymbol")}
                    </span>
                  </div>
                  <Input
                    type="number"
                    id="amount"
                    name="amount"
                    value={formData.amount}
                    onChange={handleChange}
                    step="0.01"
                    min="0.01"
                    required
                    placeholder={t("amount")}
                    className="form-input-with-prefix"
                  />
                </div>
              </div>

              <div className="form-group md:col-span-2">
                <Input
                  type="text"
                  id="description"
                  name="description"
                  label={t("description")}
                  value={formData.description}
                  onChange={handleChange}
                  placeholder={t("enterDescription")}
                  required={formData.type === "income"}
                />
              </div>

              <div className="form-group">
                <DropdownWithInput
                  id="source"
                  name="source"
                  label={isTransferForm ? t("fromAccount") : t("source")}
                  required={formData.type !== "income"}
                  options={formData.type === "income" ? targets : sources}
                  value={formData.source || ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next !== formData.source) {
                      setFormData({ ...formData, source: next });
                    }
                  }}
                  onCreate={async (name) => {
                    try {
                      const trimmed = String(name || "").trim();
                      if (!trimmed) return;
                      // For income, source (refund origin) should go to targets list
                      // For expense, source (funding) should go to sources list
                      if (formData.type === "income") {
                        if (!targets.some((n) => String(n).trim().toLowerCase() === trimmed.toLowerCase())) {
                          setTargets([...targets, trimmed]);
                        }
                      } else {
                        if (!sources.some((n) => String(n).trim().toLowerCase() === trimmed.toLowerCase())) {
                          setSources([...sources, trimmed]);
                        }
                      }
                      if (trimmed !== formData.source) {
                        setFormData({ ...formData, source: trimmed });
                      }
                    } catch (err) {
                      console.error("Error handling new source:", err);
                    }
                  }}
                  placeholder={t("enterSource")}
                />
              </div>

              <div className="form-group">
                <DropdownWithInput
                  id="target"
                  name="target"
                  label={isTransferForm ? t("toAccount") : t("target")}
                  required={formData.type !== "expense"}
                  options={
                    isTransferForm
                      ? sources.filter((n) => n.trim().toLowerCase() !== String(formData.source || "").trim().toLowerCase())
                      : formData.type === "income" ? sources : targets
                  }
                  value={formData.target || ""}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next !== formData.target) {
                      setFormData({ ...formData, target: next });
                    }
                  }}
                  onCreate={async (name) => {
                    try {
                      const trimmed = String(name || "").trim();
                      if (!trimmed) return;
                      // For income, target (destination) should go to sources list
                      // For expense, target (destination) should go to targets list
                      if (formData.type === "income") {
                        if (!sources.some((n) => String(n).trim().toLowerCase() === trimmed.toLowerCase())) {
                          setSources([...sources, trimmed]);
                        }
                      } else {
                        if (!targets.some((n) => String(n).trim().toLowerCase() === trimmed.toLowerCase())) {
                          setTargets([...targets, trimmed]);
                        }
                      }
                      if (trimmed !== formData.target) {
                        setFormData({ ...formData, target: trimmed });
                      }
                    } catch (err) {
                      console.error("Error handling new target:", err);
                    }
                  }}
                  placeholder={t("enterTarget")}
                />
              </div>
            </div>
            {!isTransferForm && (
              <div className="form-group">
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="exclude_from_reports"
                    checked={!!formData.exclude_from_reports}
                    onChange={(e) => setFormData({ ...formData, exclude_from_reports: e.target.checked })}
                    className="w-4 h-4 text-blue-600 bg-surface-muted border-line rounded focus:ring-blue-500 dark:focus:ring-blue-600 focus:ring-2"
                  />
                  <span className="text-sm font-medium text-app">{t("excludeFromReports")}</span>
                </label>
                <p className="text-xs text-muted mt-1 ml-7">{t("excludeFromReportsHelp")}</p>
              </div>
            )}
            {/* Recurring Transaction Options */}
            <div className="border-t pt-6">
              <div className="form-group">
                <label className="flex items-center space-x-3 cursor-pointer">
                  <input
                    type="checkbox"
                    name="isRecurring"
                    checked={formData.isRecurring}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        isRecurring: e.target.checked,
                      })
                    }
                    className="w-4 h-4 text-blue-600 bg-surface-muted border-line rounded-sm focus:ring-blue-500 dark:focus:ring-blue-600 ring-offset-surface focus:ring-2"
                  />
                  <span className="text-sm font-medium text-app">
                    {t("makeRecurring")}
                  </span>
                </label>
                <p className="text-xs text-muted mt-1 ml-7">
                  {t("makeRecurringDescription")}
                </p>
              </div>

              {formData.isRecurring && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="space-y-4 mt-4 p-4 bg-surface-muted rounded-lg"
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="form-group">
                      <Dropdown
                        id="recurrence_type"
                        name="recurrence_type"
                        label={t("recurrenceType")}
                        required={true}
                        options={[
                          { value: "daily", label: t("daily") },
                          { value: "weekly", label: t("weekly") },
                          { value: "monthly", label: t("monthly") },
                          { value: "yearly", label: t("yearly") },
                        ]}
                        value={formData.recurrence_type}
                        onChange={handleChange}
                      />
                    </div>

                    <div className="form-group">
                      <Input
                        type="number"
                        id="recurrence_interval"
                        name="recurrence_interval"
                        label={t("recurrenceInterval")}
                        value={formData.recurrence_interval}
                        onChange={handleChange}
                        min="1"
                        required
                        placeholder="1"
                      />
                      <p className="text-xs text-muted mt-1">
                        {t("recurrenceIntervalDescription", {
                          interval: formData.recurrence_interval,
                          type: t(formData.recurrence_type),
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="form-group">
                      <Input
                        type="date"
                        id="end_date"
                        name="end_date"
                        label={t("endDate")}
                        value={formData.end_date}
                        onChange={handleChange}
                        min={formData.date}
                      />
                      <p className="text-xs text-muted mt-1">
                        {t("endDateDescription")}
                      </p>
                    </div>

                    <div className="form-group">
                      <Input
                        type="number"
                        id="max_occurrences"
                        name="max_occurrences"
                        label={t("maxOccurrences")}
                        value={formData.max_occurrences}
                        onChange={handleChange}
                        min="1"
                        placeholder={t("unlimited")}
                      />
                      <p className="text-xs text-muted mt-1">
                        {t("maxOccurrencesDescription")}
                      </p>
                    </div>
                  </div>

                  <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-3">
                    <div className="flex items-start">
                      <svg
                        className="w-5 h-5 text-blue-500 mt-0.5 mr-2 shrink-0"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth="2"
                          d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                        ></path>
                      </svg>
                      <div className="text-sm text-blue-700 dark:text-blue-300">
                        <p className="font-medium mb-1">
                          {t("recurringTransactionPreview")}
                        </p>
                        <p>
                          {t("recurringPreviewText", {
                            amount: formatCurrency(formData.amount || 0),
                            type: t(formData.recurrence_type),
                            interval: formData.recurrence_interval,
                            startDate: new Date(
                              formData.date,
                            ).toLocaleDateString(),
                          })}
                        </p>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            <div className="flex justify-between items-center gap-4 pt-6">
              <div
                className="icon-circle p-3 cursor-pointer active:scale-95"
                onClick={() => setShowDeleteModal(true)}
              >
                <img
                  src="/icons/trash.svg"
                  alt={t("delete")}
                  className="w-6 h-6 icon-tint-danger"
                />
              </div>

              <div className="flex justify-end">
                <Button
                  variant="primary"
                  type="submit"
                  disabled={loading}
                  icon={
                    <Icon
                      src="/icons/save.svg"
                      size="md"
                      variant="accent"
                      className="shrink-0 w-6 h-6"
                    />
                  }
                  haptic="impact"
                >
                  {loading ? (
                    <span className="flex items-center">
                      <span className="spinner mr-1 sm:mr-2"></span>
                      <span className="hidden sm:inline">{t("updating")}</span>
                    </span>
                  ) : (
                    <>
                      <span className="sm:hidden">{t("save")}</span>
                      <span className="hidden sm:inline">
                        {t("saveTransaction")}
                      </span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </Card>
      <Modal
        show={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title={t("pleaseConfirm")}
        onConfirm={handleDelete}
        confirmText={t("delete")}
      >
        <p>{t("areYouSureYouWantToDeleteThisTransaction")}</p>
      </Modal>
      </AnimatedSection>
    </div>
    </AnimatedPage>
  );
};

export default EditTransaction;
