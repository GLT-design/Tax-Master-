import React, { useState, useEffect, useMemo } from 'react';
import {
  Deductor,
  FilingRecord,
  QuarterKey,
  FormDefinition,
  CustomNoteTemplate,
  AppSettings,
  DueDateCalendarItem,
} from '../types';
import {
  FYS,
  TYS,
  QK,
  FORMS,
  STATUSES,
  formOf,
  qInfo,
  tdsDue,
  fmtD,
  todayISO,
  diff,
  dLabel,
  XF_FIELDS,
  xLabel,
  TDS_SECTIONS,
  sectionsForForm,
  getSectionsForRegime,
  is2025Act,
  getGoverningActInfo,
  mapSectionByRegime,
  validateSectionForRegime,
  FILING_NOTE_TEMPLATES,
  FilingNoteTemplate,
  calcChallanDelayInterest,
  calcLateFilingFee,
  validateTan,
  validateFilingDates,
  money,
  uid,
  buildRecurringQuarterFilings,
  findConflictingFilings,
  findMostRecentFiledReturn,
  buildSmartAutoFillPayload,
  buildDeductorMasterAutoFillPayload,
  validateDeductorMasterCompleteness,
  buildSaveWithRecurringSchedule,
} from '../utils/tds';
import {
  evaluateFilingDueDateWarning,
  findMatchingTdsCalendarItem,
  getEffectiveCalendarDate,
} from '../utils/dueDateCalendar';
import {
  X,
  Calendar,
  AlertCircle,
  MessageSquare,
  CheckCircle2,
  AlertTriangle,
  Receipt,
  FileText,
  Percent,
  Clock,
  Sparkles,
  ShieldAlert,
  ArrowRight,
  Info,
  Calculator,
  Sliders,
  Check,
  Plus,
  Repeat,
  Copy,
  Eye,
  Wand2,
  UserCheck,
} from 'lucide-react';
import { useUiFeedback } from './UiFeedback';

interface FilingModalProps {
  record: FilingRecord | null;
  isNew: boolean;
  deductors: Deductor[];
  onSave: (record: FilingRecord) => void;
  onBulkSave?: (records: FilingRecord[], summaryNote?: string) => void;
  onViewExisting?: (existingRecord: FilingRecord) => void;
  onClose: () => void;
  existingRecords: FilingRecord[];
  initialTab?: 'details' | 'calculator' | 'notes' | 'recurring';
  yearMode?: 'fy' | 'ty';
  noteTemplates?: CustomNoteTemplate[];
  onSaveTemplates?: (templates: CustomNoteTemplate[]) => void;
  appSettings?: AppSettings;
  dueDateCalendar?: DueDateCalendarItem[];
}

export const FilingModal: React.FC<FilingModalProps> = ({
  record,
  isNew,
  deductors,
  onSave,
  onBulkSave,
  onViewExisting,
  onClose,
  existingRecords,
  initialTab = 'details',
  yearMode = 'fy',
  noteTemplates,
  onSaveTemplates,
  appSettings,
  dueDateCalendar,
}) => {
  const { confirmAction, notify } = useUiFeedback();
  const [activeTab, setActiveTab] = useState<'details' | 'calculator' | 'notes' | 'recurring'>(initialTab);
  const [form, setForm] = useState<FilingRecord>(
    record || ({} as FilingRecord)
  );
  const [error, setError] = useState('');
  const [inspectingExisting, setInspectingExisting] = useState<FilingRecord | null>(null);
  const [recurringRuleEnabled, setRecurringRuleEnabled] = useState<boolean>(false);
  const [autoFillFeedback, setAutoFillFeedback] = useState<string>('');
  const [newTplLabel, setNewTplLabel] = useState('');
  const [newTplTarget, setNewTplTarget] = useState<'remarks' | 'notes'>('remarks');
  const [newTplText, setNewTplText] = useState('');
  const activeTemplates: FilingNoteTemplate[] = (noteTemplates && noteTemplates.length > 0 ? noteTemplates : FILING_NOTE_TEMPLATES);

  // Recurring / Bulk Duplicate state
  const [bulkQuarters, setBulkQuarters] = useState<QuarterKey[]>(() => {
    const srcQ = record?.q || 'Q1';
    const others = QK.filter((q) => q !== srcQ);
    return others.length > 0 ? others : ['Q1', 'Q2', 'Q3', 'Q4'];
  });
  const [bulkForms, setBulkForms] = useState<string[]>(() =>
    record?.form ? [record.form] : ['140 (26Q)']
  );
  const [bulkSkipDuplicates, setBulkSkipDuplicates] = useState(true);
  const [bulkResetSubmission, setBulkResetSubmission] = useState(true);
  const [bulkCarrySection, setBulkCarrySection] = useState(true);
  const [bulkIncludeRemarks, setBulkIncludeRemarks] = useState(false);

  // Dates for challan delay calculation
  const [deductionDate, setDeductionDate] = useState<string>(() => {
    return form.x?.dedDate || '';
  });
  const [challanDepositDate, setChallanDepositDate] = useState<string>(() => {
    return form.x?.depDate || form.filed || '';
  });

  // What-if simulator date in the dedicated calculator tab
  const [simulatedFilingDate, setSimulatedFilingDate] = useState<string>(() => {
    return form.filed || todayISO();
  });

  useEffect(() => {
    if (record) {
      setForm(JSON.parse(JSON.stringify(record)));
      setError('');
      setInspectingExisting(null);
      setRecurringRuleEnabled(false);
      setAutoFillFeedback('');
      setDeductionDate(record.x?.dedDate || '');
      setChallanDepositDate(record.x?.depDate || record.filed || '');
      setSimulatedFilingDate(record.filed || todayISO());
      setBulkForms([record.form || '140 (26Q)']);
      const others = QK.filter((q) => q !== record.q);
      setBulkQuarters(others.length > 0 ? others : ['Q1', 'Q2', 'Q3', 'Q4']);
    }
  }, [record]);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  if (!record) return null;

  const currentDeductor =
    deductors.find((d) => d.code === form.code) || ({} as Deductor);
  const fy0 = parseInt(form.fy, 10) || 2026;
  const currentQInfo = qInfo(form.q, fy0);

  const dueDateWarning = useMemo(() => {
    return evaluateFilingDueDateWarning({
      dueDateCalendar,
      fy: form.fy,
      quarter: form.q,
      form: form.form,
      recordDue: form.due,
      dueCustom: form.dueCustom,
      status: form.status,
    });
  }, [dueDateCalendar, form.fy, form.q, form.form, form.due, form.dueCustom, form.status]);

  const statutoryDue = dueDateWarning.statutoryDueDate || tdsDue(form.q, fy0, form.form);
  const effectiveDue = dueDateWarning.effectiveDueDate || form.due || statutoryDue;
  const fm: FormDefinition = formOf(form.form);

  // Determine active tax regime based on FY/TY and effective date (1 April 2026)
  const is2025 = is2025Act(form.fy, yearMode);
  const governingAct = getGoverningActInfo(form.fy, yearMode);

  // Available statutory sections for this return form filtered by statutory regime
  const availableSections = useMemo(() => {
    return getSectionsForRegime(form.form, is2025);
  }, [form.form, is2025]);

  // Active section definition
  const activeSecCode = form.x?.secCode || (availableSections[0] ? availableSections[0].code : '');
  const activeSectionDef = availableSections.find((s) => s.code === activeSecCode) || availableSections[0];

  // Anti-mixing validation for the selected section against active regime
  const sectionValidation = useMemo(() => {
    return validateSectionForRegime(activeSecCode, is2025);
  }, [activeSecCode, is2025]);

  // Real-time TAN validation
  const tanValidation = useMemo(() => {
    return validateTan(currentDeductor.tan);
  }, [currentDeductor.tan]);

  // Real-time Deductor Master completeness check for Auto-Fill
  const matchedMasterDeductor = useMemo(() => {
    return form.code ? deductors.find((d) => d.code === form.code) || null : null;
  }, [deductors, form.code]);

  const deductorMasterValidation = useMemo(() => {
    return validateDeductorMasterCompleteness(matchedMasterDeductor);
  }, [matchedMasterDeductor]);

  // Tax amount parsed
  const parsedTaxAmt = Number(String(form.x?.amt || '0').replace(/,/g, '')) || 0;

  // Real-time Challan Payment Delay & Penalty u/s 201(1A) / 2025 Act equivalent
  const challanPenalty = useMemo(() => {
    return calcChallanDelayInterest(deductionDate, challanDepositDate, parsedTaxAmt, {
      ratePerMonth: appSettings?.interest201RateMonthly ?? 1.5,
      is2025,
    });
  }, [deductionDate, challanDepositDate, parsedTaxAmt, appSettings?.interest201RateMonthly, is2025]);

  // Real-time Return Filing Late Fee u/s 234E & Penalty u/s 271H based on CURRENT form filing date
  const returnLateFee = useMemo(() => {
    return calcLateFilingFee(effectiveDue, form.filed || simulatedFilingDate, parsedTaxAmt, {
      feePerDay: appSettings?.sec234eDailyFee ?? 200,
      is2025,
    });
  }, [effectiveDue, form.filed, simulatedFilingDate, parsedTaxAmt, appSettings?.sec234eDailyFee, is2025]);

  // Calculator tab simulated late fee
  const simLateFee = useMemo(() => {
    return calcLateFilingFee(effectiveDue, simulatedFilingDate, parsedTaxAmt, {
      feePerDay: appSettings?.sec234eDailyFee ?? 200,
      is2025,
    });
  }, [effectiveDue, simulatedFilingDate, parsedTaxAmt, appSettings?.sec234eDailyFee, is2025]);

  // Gap in days for the timeline
  const gapDays = useMemo(() => {
    const fDate = form.filed || simulatedFilingDate;
    if (!fDate || !effectiveDue) return 0;
    return diff(fDate, effectiveDue);
  }, [form.filed, simulatedFilingDate, effectiveDue]);

  // Real-time Timeline Date Validation
  const dateValidation = useMemo(() => {
    return validateFilingDates({
      dueDate: effectiveDue,
      prepDate: form.prep,
      filedDate: form.filed,
      deductionDate: deductionDate,
      challanDate: challanDepositDate,
    });
  }, [effectiveDue, form.prep, form.filed, deductionDate, challanDepositDate]);

  // Real-time Duplicate / Conflicting Filing Detection (same deductor + FY + quarter + form)
  const conflictResult = useMemo(() => {
    return findConflictingFilings(
      {
        id: form.id,
        code: form.code,
        fy: form.fy,
        q: form.q,
        form: form.form,
      },
      existingRecords
    );
  }, [form.id, form.code, form.fy, form.q, form.form, existingRecords]);
  const primaryConflict = conflictResult.exactMatch;

  // Most recently filed return for selected deductor (Smart Auto-Fill source)
  const latestFiledReturn = useMemo(() => {
    return findMostRecentFiledReturn(form.code, existingRecords, {
      excludeId: form.id,
      preferredForm: form.form,
    });
  }, [form.code, existingRecords, form.id, form.form]);

  // Live preview when Recurring Rule is toggled on for a new record
  const recurringSchedulePreview = useMemo(() => {
    return buildSaveWithRecurringSchedule({
      primaryRecord: { ...form, due: effectiveDue },
      recurringEnabled: recurringRuleEnabled,
      isNew,
      existingRecords,
    });
  }, [form, effectiveDue, recurringRuleEnabled, isNew, existingRecords]);

  const handleViewExistingClick = (existing: FilingRecord) => {
    if (onViewExisting) {
      onViewExisting(existing);
    } else {
      setInspectingExisting(existing);
    }
  };

  const handleSmartAutoFill = () => {
    if (!form.code) {
      notify('Select a deductor before running Smart Auto-Fill.', 'warning');
      return;
    }
    if (!latestFiledReturn) {
      notify('No previously filed return found for this deductor.', 'warning');
      return;
    }

    const payload = buildSmartAutoFillPayload({
      sourceRecord: latestFiledReturn,
      deductor: currentDeductor,
      targetFy: form.fy,
      targetForm: form.form,
      yearMode,
    });

    setForm((prev) => ({
      ...prev,
      x: {
        ...(prev.x || {}),
        branchName: payload.branchName,
        branchCode: payload.branchCode,
        contactPerson: payload.contactPerson,
        contactPhone: payload.contactPhone,
        contactEmail: payload.contactEmail,
        bsrCode: payload.bsrCode || prev.x?.bsrCode || '',
        stmt: payload.stmt || prev.x?.stmt || 'Regular',
        secCode: payload.secCode || prev.x?.secCode || '',
        secRate: payload.secRate || prev.x?.secRate || '',
        cnt: payload.cnt || prev.x?.cnt || '',
        amt: payload.amt || prev.x?.amt || '',
      },
    }));

    const sourceSummary = `${latestFiledReturn.form} · ${latestFiledReturn.q} · FY ${latestFiledReturn.fy}${
      latestFiledReturn.filed ? ` (Filed ${fmtD(latestFiledReturn.filed)})` : ''
    }`;
    setAutoFillFeedback(`Prepopulated branch, contact & return defaults from ${sourceSummary}.`);
    notify('Smart Auto-Fill Applied', 'success', `Prepopulated from ${sourceSummary}.`);
  };

  const handleDeductorMasterAutoFill = () => {
    if (!form.code) {
      notify('Select a deductor before running Auto-Fill.', 'warning');
      return;
    }
    const masterDeductor = deductors.find((d) => d.code === form.code);
    if (!masterDeductor) {
      notify(`Deductor code ${form.code} was not found in Deductor Master.`, 'warning');
      return;
    }

    const calEntry = findMatchingTdsCalendarItem(dueDateCalendar, {
      fy: form.fy,
      quarter: form.q,
      form: form.form,
    });
    const resolvedDue = calEntry
      ? getEffectiveCalendarDate(calEntry)
      : tdsDue(form.q, parseInt(form.fy, 10) || 2026, form.form);

    const payload = buildDeductorMasterAutoFillPayload({
      deductor: masterDeductor,
      targetFy: form.fy,
      targetQuarter: form.q,
      targetForm: form.form,
      yearMode,
      currentExtra: form.x,
      resolvedDueDate: resolvedDue,
    });

    setForm((prev) => ({
      ...prev,
      due: !prev.dueCustom && payload.due ? payload.due : prev.due,
      x: {
        ...(prev.x || {}),
        deductorAddress: payload.deductorAddress,
        branchName: payload.branchName,
        branchCode: payload.branchCode,
        contactPerson: payload.contactPerson,
        contactPhone: payload.contactPhone,
        contactEmail: payload.contactEmail,
        stmt: payload.stmt || 'Regular',
        secCode: payload.secCode || prev.x?.secCode || '',
        secRate: payload.secRate || prev.x?.secRate || '',
      },
    }));

    const label = masterDeductor.short || masterDeductor.name || form.code;
    const validation = validateDeductorMasterCompleteness(masterDeductor);
    if (!validation.isComplete) {
      const missingText = validation.missingFields.join(', ');
      setAutoFillFeedback(
        `Populated available Deductor Master details for ${label}. Missing in master record: ${missingText}.`
      );
      notify(
        'Auto-Fill Applied (Incomplete Master Data)',
        'warning',
        `Populated available fields for ${label}. Missing: ${missingText}.`
      );
      return;
    }

    setAutoFillFeedback(
      `Populated deductor address, contact details & ${form.q} Form ${fm.f} return headers from Deductor Master (${label}).`
    );
    notify(
      'Auto-Fill Applied from Deductor Master',
      'success',
      `Updated address, contact info, due date & section headers for ${label}.`
    );
  };

  const handleDeductorChange = (code: string) => {
    setAutoFillFeedback('');
    setForm((prev) => ({ ...prev, code }));
  };

  const handlePeriodOrFormChange = (
    key: 'fy' | 'q' | 'form',
    val: string
  ) => {
    const updated = { ...form, [key]: val };
    const newFy0 = parseInt(updated.fy, 10) || 2026;
    if (!updated.dueCustom) {
      const calEntry = findMatchingTdsCalendarItem(dueDateCalendar, {
        fy: updated.fy,
        quarter: updated.q,
        form: updated.form,
      });
      updated.due = calEntry ? getEffectiveCalendarDate(calEntry) : tdsDue(updated.q, newFy0, updated.form);
    }
    const newIs2025 = is2025Act(updated.fy, yearMode);
    // When form or year changes, preserve user section by mapping it to the target statutory regime
    if (key === 'form' || key === 'fy') {
      const secs = getSectionsForRegime(updated.form, newIs2025);
      const currentCode = updated.x?.secCode || '';
      const mappedCode = mapSectionByRegime(currentCode, newIs2025);
      const matchingSec = secs.find((s) => s.code === mappedCode) || secs[0];
      if (matchingSec) {
        updated.x = {
          ...(updated.x || {}),
          secCode: matchingSec.code,
          secRate: matchingSec.defaultRate,
        };
      }
    }
    setForm(updated);
  };

  const handleSectionChange = (secCode: string) => {
    const sec = availableSections.find((s) => s.code === secCode);
    setForm((prev) => ({
      ...prev,
      x: {
        ...(prev.x || {}),
        secCode,
        secRate: sec ? sec.defaultRate : prev.x?.secRate || '',
      },
    }));
  };

  const handleStatusChange = (status: any) => {
    const today = todayISO();
    const updated = { ...form, status };
    if (status === 'Prepared' && !updated.prep) {
      updated.prep = today;
    }
    if (status === 'Filed') {
      if (!updated.filed) {
        updated.filed = today;
        setSimulatedFilingDate(today);
      }
      if (!updated.prep) updated.prep = updated.filed;
      if (!challanDepositDate) setChallanDepositDate(updated.filed);
    }
    setForm(updated);
  };

  const handleDueTypeChange = (type: 'statutory' | 'custom' | 'none') => {
    if (type === 'statutory') {
      const calDue = dueDateWarning.calendarItem
        ? getEffectiveCalendarDate(dueDateWarning.calendarItem)
        : statutoryDue;
      setForm((prev) => ({
        ...prev,
        dueCustom: false,
        due: calDue,
      }));
    } else if (type === 'custom') {
      setForm((prev) => ({
        ...prev,
        dueCustom: true,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        dueCustom: false,
        due: '',
      }));
    }
  };

  const handleExtraChange = (key: string, val: string) => {
    setForm((prev) => ({
      ...prev,
      x: {
        ...(prev.x || {}),
        [key]: val,
      },
    }));
  };

  // One-click apply template note
  const handleApplyTemplate = (tmpl: FilingNoteTemplate) => {
    if (tmpl.target === 'remarks') {
      setForm((prev) => ({
        ...prev,
        remarks: prev.remarks
          ? `${prev.remarks}\n${tmpl.text}`
          : tmpl.text,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        notes: prev.notes ? `${prev.notes}\n${tmpl.text}` : tmpl.text,
      }));
    }
  };

  // Apply Section 234E late fee directly into form
  const handleApplyLateFee = () => {
    const feeToApply = simLateFee.fee234e;
    setForm((prev) => ({
      ...prev,
      x: {
        ...(prev.x || {}),
        lateFee234e: String(feeToApply),
        filingDelay: String(simLateFee.daysLate),
      },
      remarks: prev.remarks
        ? `${prev.remarks}\nLate fee u/s 234E of ₹${feeToApply} (${simLateFee.daysLate} days delay @ ₹200/day) computed and paid.`
        : `Late fee u/s 234E of ₹${feeToApply} (${simLateFee.daysLate} days delay @ ₹200/day) computed and paid.`,
    }));
  };

  // Apply Section 201(1A) interest directly into form
  const handleApplyChallanInterest = () => {
    const intToApply = challanPenalty.interestDue;
    setForm((prev) => ({
      ...prev,
      x: {
        ...(prev.x || {}),
        challanInt: String(intToApply),
        challanDelay: String(challanPenalty.monthsOfDelay),
      },
      remarks: prev.remarks
        ? `${prev.remarks}\nInterest u/s 201(1A) of ₹${intToApply} (${challanPenalty.monthsOfDelay} month(s) delay @ 1.5%/month) calculated and deposited.`
        : `Interest u/s 201(1A) of ₹${intToApply} (${challanPenalty.monthsOfDelay} month(s) delay @ 1.5%/month) calculated and deposited.`,
    }));
  };

  // Apply Both
  const handleApplyBoth = () => {
    handleApplyLateFee();
    handleApplyChallanInterest();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!form.code) {
      setError('Please select a deductor.');
      return;
    }

    // Save deduction and deposit dates into extra data
    const finalForm: FilingRecord = {
      ...form,
      x: {
        ...(form.x || {}),
        secCode: activeSecCode,
        secRate: form.x?.secRate || activeSectionDef?.defaultRate || '',
        dedDate: deductionDate,
        depDate: challanDepositDate,
        challanDelay: challanPenalty.isDelayed ? String(challanPenalty.monthsOfDelay) : '0',
        challanInt: challanPenalty.isDelayed ? String(challanPenalty.interestDue) : '0',
        filingDelay: simLateFee.isLate ? String(simLateFee.daysLate) : '0',
        lateFee234e: simLateFee.isLate ? String(simLateFee.fee234e) : '0',
      },
    };

    const warnings: string[] = [];
    if (dateValidation.hasErrors) {
      warnings.push(...dateValidation.messages);
    }
    if (!tanValidation.isValid && currentDeductor.tan) {
      warnings.push(`Deductor TAN warning: ${tanValidation.message}`);
    }
    if (finalForm.status === 'Filed' && !finalForm.filed) {
      warnings.push('Status is "Filed" but no filing date is provided.');
    }
    if (finalForm.status === 'Filed' && !finalForm.ack) {
      warnings.push('Status is "Filed" but no 15-digit acknowledgement number is entered.');
    }
    if (finalForm.ack && !/^\d{15}$/.test(finalForm.ack.trim())) {
      warnings.push('Acknowledgement receipt number is normally 15 numeric digits.');
    }

    if (conflictResult.hasConflict && primaryConflict) {
      warnings.push(
        `A filing record for ${currentDeductor.short || finalForm.code} · ${finalForm.q} · Form ${finalForm.form} already exists (Status: ${primaryConflict.status}${primaryConflict.ack ? `, Ack: ${primaryConflict.ack}` : ''}).`
      );
    }

    if (warnings.length > 0) {
      const ok = await confirmAction({
        title: 'Save Filing Record With Warnings?',
        message: `${warnings.join('\n')}\n\nDo you want to save this filing record anyway?`,
        confirmLabel: 'Save Anyway',
      });
      if (!ok) {
        return;
      }
    }

    const recurringResult = buildSaveWithRecurringSchedule({
      primaryRecord: finalForm,
      recurringEnabled: recurringRuleEnabled,
      isNew,
      existingRecords,
    });

    if (isNew && recurringRuleEnabled && recurringResult.scheduledCount > 0) {
      const scheduledLabel = recurringResult.recordsToSave
        .filter((r) => r.id !== finalForm.id)
        .map((r) => r.q)
        .join(', ');
      const skipNote =
        recurringResult.skippedQuarters.length > 0
          ? ` (${recurringResult.skippedQuarters.length} existing quarter skipped)`
          : '';
      const summary = `Saved ${finalForm.form} (${finalForm.q}) & scheduled ${scheduledLabel} for FY ${finalForm.fy}${skipNote}.`;

      if (onBulkSave) {
        onBulkSave(recurringResult.recordsToSave, summary);
      } else {
        recurringResult.recordsToSave.forEach((rec) => onSave(rec));
      }
      return;
    }

    onSave(finalForm);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-4xl w-full border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        {/* Modal Top Header */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/80">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wide bg-[#0f2145] text-white">
                Statutory Return Modal
              </span>
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Compliance &amp; Penalty Management
              </span>
            </div>
            <h3 className="text-base font-bold text-[#0f2145] dark:text-[#f5d061] mt-0.5">
              {isNew ? 'Add Quarterly TDS / TCS Filing' : 'Edit Filing Record'} · Form {fm.f}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {currentQInfo.name} · FY {form.fy} (AY {parseInt(form.fy, 10) + 1}-{String((parseInt(form.fy, 10) + 2) % 100).padStart(2, '0')})
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-md hover:bg-slate-200/50 dark:hover:bg-slate-700/60 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL NAVIGATION TABS */}
        <div className="flex flex-wrap border-b border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/50 px-6 gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`py-2.5 px-4 border-b-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'details'
                ? 'border-[#0f2145] text-[#0f2145] dark:text-[#f5d061] bg-white dark:bg-slate-900 rounded-t'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>1. Filing &amp; Return Details</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('calculator')}
            className={`py-2.5 px-4 border-b-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'calculator'
                ? 'border-[#0f2145] text-[#0f2145] dark:text-[#f5d061] bg-white dark:bg-slate-900 rounded-t'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>2. Sec 234E &amp; Interest Calculator</span>
            {(simLateFee.fee234e > 0 || challanPenalty.interestDue > 0) && (
              <span className="ml-1 px-1.5 py-0.2 bg-rose-600 text-white rounded-full text-[10px] font-extrabold animate-pulse">
                {money(simLateFee.fee234e + challanPenalty.interestDue)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('notes')}
            className={`py-2.5 px-4 border-b-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'notes'
                ? 'border-[#0f2145] text-[#0f2145] dark:text-[#f5d061] bg-white dark:bg-slate-900 rounded-t'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>3. Remarks &amp; Internal Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recurring')}
            className={`py-2.5 px-4 border-b-2 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
              activeTab === 'recurring'
                ? 'border-[#881337] text-[#881337] dark:text-rose-300 bg-white dark:bg-slate-900 rounded-t'
                : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" />
            <span>4. Bulk Duplicate / Recurring</span>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6 text-xs">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Real-time Date Sequence Error / Warning Banner */}
          {dateValidation.messages.length > 0 && (
            <div
              className={`p-3 rounded-lg border flex items-start gap-2.5 ${
                dateValidation.hasErrors
                  ? 'bg-rose-50 border-rose-300 text-rose-900'
                  : 'bg-amber-50 border-amber-300 text-amber-900'
              }`}
            >
              {dateValidation.hasErrors ? (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-0.5 text-xs">
                <span className="font-bold">
                  {dateValidation.hasErrors ? 'Timeline Validation Alert:' : 'Statutory Date Advisory:'}
                </span>
                <ul className="list-disc list-inside space-y-0.5 font-medium">
                  {dateValidation.messages.map((msg, i) => (
                    <li key={i}>{msg}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Real-Time Statutory Due Date Calendar Warning (Passed / Due Within 7 Days) */}
          {dueDateWarning.level !== 'none' && activeTab !== 'recurring' && (
            <div
              role="alert"
              data-testid="filing-due-warning-banner"
              className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                dueDateWarning.level === 'overdue'
                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 text-rose-950 dark:text-rose-100'
                  : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100'
              }`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                {dueDateWarning.level === 'overdue' ? (
                  <AlertCircle className="w-4.5 h-4.5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <Clock className="w-4.5 h-4.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span
                      className={`font-bold text-xs ${
                        dueDateWarning.level === 'overdue'
                          ? 'text-rose-900 dark:text-rose-200'
                          : 'text-amber-900 dark:text-amber-200'
                      }`}
                    >
                      {dueDateWarning.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                      · Due {fmtD(dueDateWarning.effectiveDueDate)}
                      {dueDateWarning.isExtended && dueDateWarning.statutoryDueDate
                        ? ` (Extended from ${fmtD(dueDateWarning.statutoryDueDate)})`
                        : ''}
                      {' · '}
                      {dueDateWarning.notificationRef}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-700 dark:text-slate-300 leading-snug">
                    {dueDateWarning.message}
                  </p>
                </div>
              </div>

              {dueDateWarning.level === 'overdue' && activeTab !== 'calculator' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('calculator')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Sec 234E Late Fee</span>
                </button>
              )}
            </div>
          )}

          {/* Real-Time Conflict Alert System: Warns when creating/configuring a duplicate deductor + quarter + form filing */}
          {primaryConflict && activeTab !== 'recurring' && (
            <div
              role="alert"
              data-testid="filing-conflict-alert"
              className="p-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <ShieldAlert className="w-4.5 h-4.5 text-[#881337] dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="font-bold text-xs text-slate-900 dark:text-white">
                      {isNew
                        ? 'Conflicting Quarterly Filing Already Exists'
                        : 'Duplicate Record Conflict Detected'}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-[#881337] dark:text-amber-300">
                      {currentDeductor.short || form.code} · {form.q} · {form.form} · {yearMode === 'ty' ? 'TY' : 'FY'} {form.fy}
                    </span>
                    {conflictResult.allMatches.length > 1 && (
                      <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                        · {conflictResult.allMatches.length} matching records
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-slate-700 dark:text-slate-300 leading-snug">
                    Existing record status:{' '}
                    <strong className="font-bold text-slate-900 dark:text-white">
                      {primaryConflict.status}
                    </strong>
                    {' · '}Due{' '}
                    <span className="font-mono tabular-nums font-semibold">
                      {fmtD(primaryConflict.due)}
                    </span>
                    {primaryConflict.filed ? (
                      <>
                        {' · '}Filed{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {fmtD(primaryConflict.filed)}
                        </span>
                      </>
                    ) : null}
                    {primaryConflict.ack ? (
                      <>
                        {' · '}Ack{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {primaryConflict.ack}
                        </span>
                      </>
                    ) : null}
                    {primaryConflict.x?.secCode ? (
                      <>
                        {' · '}Sec{' '}
                        <span className="font-mono font-semibold">
                          {primaryConflict.x.secCode}
                        </span>
                      </>
                    ) : null}
                    {primaryConflict.x?.amt ? (
                      <>
                        {' · '}Tax{' '}
                        <span className="font-mono tabular-nums font-semibold">
                          {money(primaryConflict.x.amt)}
                        </span>
                      </>
                    ) : null}
                    . Open the existing filing to update or verify it before adding another entry.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleViewExistingClick(primaryConflict)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold text-xs shadow-xs transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View Existing</span>
              </button>
            </div>
          )}

          {/* Fallback Inline Existing Record Preview (when parent omits onViewExisting) */}
          {inspectingExisting && (
            <div className="p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  Existing Record Snapshot — {inspectingExisting.code} · {inspectingExisting.q} · {inspectingExisting.form} (FY {inspectingExisting.fy})
                </span>
                <button
                  type="button"
                  onClick={() => setInspectingExisting(null)}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-slate-700 dark:text-slate-300 font-mono tabular-nums">
                <div>Status: <strong>{inspectingExisting.status}</strong></div>
                <div>Due: <strong>{fmtD(inspectingExisting.due)}</strong></div>
                <div>Filed: <strong>{fmtD(inspectingExisting.filed)}</strong></div>
                <div>Ack: <strong>{inspectingExisting.ack || '—'}</strong></div>
              </div>
              {inspectingExisting.remarks && (
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Remarks: {inspectingExisting.remarks}
                </p>
              )}
            </div>
          )}

          {/* TAB 1: FILING & RETURN DETAILS */}
          {activeTab === 'details' && (
            <div className="space-y-6">
              {/* 1. Deductor & Filing Key Info */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                      Deductor &amp; Entity Information
                    </span>
                    {currentDeductor.tan && (
                      <span
                        className={`text-[11px] font-semibold ${
                          tanValidation.isValid
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        · {tanValidation.isValid ? 'Valid TAN Format' : tanValidation.message}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {latestFiledReturn ? (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                        Latest Filed: {latestFiledReturn.q} · {latestFiledReturn.form.split(' ')[0]}
                        {latestFiledReturn.filed ? ` (${fmtD(latestFiledReturn.filed)})` : ''}
                      </span>
                    ) : form.code ? (
                      <span className="text-[11px] text-slate-400 hidden sm:inline">
                        No prior filed return
                      </span>
                    ) : null}
                    {deductorMasterValidation.hasSelection && !deductorMasterValidation.isComplete && (
                      <span
                        data-testid="incomplete-master-badge"
                        role="status"
                        title={`Missing in Deductor Master: ${deductorMasterValidation.missingFields.join(', ')}`}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-300/90 dark:border-amber-700 bg-amber-50/90 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-[10.5px] font-semibold whitespace-nowrap"
                      >
                        <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Warning: Incomplete Master Data</span>
                      </span>
                    )}
                    <button
                      type="button"
                      data-testid="deductor-autofill-btn"
                      onClick={handleDeductorMasterAutoFill}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        form.code
                          ? 'bg-[#881337] hover:bg-[#9f1239] text-white shadow-xs'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title="Populate deductor address, contact details and basic return headers from saved Deductor Master data"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#f5d061]" />
                      <span>Auto-Fill</span>
                    </button>
                    <button
                      type="button"
                      data-testid="smart-autofill-btn"
                      onClick={handleSmartAutoFill}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                        latestFiledReturn
                          ? 'bg-[#0f2145] hover:bg-[#162d59] text-white shadow-xs'
                          : 'border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title={
                        latestFiledReturn
                          ? `Prepopulate branch, contact, BSR & section from ${latestFiledReturn.form} (${latestFiledReturn.q} · FY ${latestFiledReturn.fy})`
                          : 'Select a deductor with a previously filed return to auto-fill'
                      }
                    >
                      <Wand2 className="w-3.5 h-3.5 text-[#f5d061]" />
                      <span>Smart Auto-Fill</span>
                    </button>
                  </div>
                </div>

                {autoFillFeedback && (
                  <div
                    role="status"
                    className="px-3 py-2 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 text-[11.5px] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{autoFillFeedback}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoFillFeedback('')}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Select Deductor *</span>
                    <select
                      required
                      value={form.code}
                      onChange={(e) => handleDeductorChange(e.target.value)}
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-medium cursor-pointer"
                    >
                      <option value="">— Select deductor —</option>
                      {deductors.map((d) => (
                        <option key={d.code} value={d.code}>
                          {dLabel(d)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-500">Code</span>
                    <input
                      type="text"
                      readOnly
                      value={currentDeductor.code || '—'}
                      className="bg-slate-100 border border-slate-200 rounded p-2 text-slate-700 select-none font-bold"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-500 flex items-center justify-between">
                      <span>TAN</span>
                      {currentDeductor.tan && (
                        <span className="text-[10px] text-slate-400">10 Chars</span>
                      )}
                    </span>
                    <input
                      type="text"
                      readOnly
                      value={currentDeductor.tan || '—'}
                      className={`border rounded p-2 select-none font-mono font-bold ${
                        tanValidation.isValid
                          ? 'bg-emerald-50/50 border-emerald-300 text-emerald-900'
                          : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    />
                  </label>

                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold text-slate-500">Client / Deductor Legal Name</span>
                    <input
                      type="text"
                      readOnly
                      value={currentDeductor.name || '—'}
                      className="bg-slate-100 border border-slate-200 rounded p-2 text-slate-700 select-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-500">PAN</span>
                    <input
                      type="text"
                      readOnly
                      value={currentDeductor.pan || '—'}
                      className="bg-slate-100 border border-slate-200 rounded p-2 text-slate-700 font-mono select-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-500">Challan Payment Date</span>
                    <input
                      type="date"
                      value={challanDepositDate}
                      onChange={(e) => {
                        setChallanDepositDate(e.target.value);
                        handleExtraChange('depDate', e.target.value);
                      }}
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                </div>
                {/* Return Address, Branch & Contact Details (prepopulated via Auto-Fill) */}
                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3 pt-1">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Deductor Address</span>
                    <input
                      type="text"
                      value={(form.x || {}).deductorAddress || ''}
                      onChange={(e) => handleExtraChange('deductorAddress', e.target.value)}
                      placeholder={currentDeductor.address || 'Registered deductor address'}
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Branch / Division</span>
                    <input
                      type="text"
                      value={(form.x || {}).branchName || ''}
                      onChange={(e) => handleExtraChange('branchName', e.target.value)}
                      placeholder={currentDeductor.short || 'Head Office'}
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Branch / AO Code</span>
                    <input
                      type="text"
                      value={(form.x || {}).branchCode || ''}
                      onChange={(e) => handleExtraChange('branchCode', e.target.value)}
                      placeholder="e.g. BR-MUM-01"
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 font-mono focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Contact Person</span>
                    <input
                      type="text"
                      value={(form.x || {}).contactPerson || ''}
                      onChange={(e) => handleExtraChange('contactPerson', e.target.value)}
                      placeholder={currentDeductor.rpName || currentDeductor.accName || 'Authorized Contact'}
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Contact Mobile</span>
                    <input
                      type="text"
                      value={(form.x || {}).contactPhone || ''}
                      onChange={(e) => handleExtraChange('contactPhone', e.target.value)}
                      placeholder={currentDeductor.rpPhone || currentDeductor.accPhone || '+91 98XXXXXXXX'}
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 font-mono focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5 pt-1">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Contact Email</span>
                    <input
                      type="email"
                      value={(form.x || {}).contactEmail || ''}
                      onChange={(e) => handleExtraChange('contactEmail', e.target.value)}
                      placeholder={currentDeductor.rpEmail || currentDeductor.email || 'tax@company.in'}
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Challan No / BSR</span>
                    <input
                      type="text"
                      value={(form.x || {}).challanNo || ''}
                      onChange={(e) => handleExtraChange('challanNo', e.target.value)}
                      placeholder="e.g. BSR 0002345 / Ch 00182"
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 font-mono focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Challan Amount (Rs.)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={(form.x || {}).challanAmt || (form.x || {}).dep || ''}
                      onChange={(e) => handleExtraChange('challanAmt', e.target.value)}
                      placeholder="e.g. 50000"
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 font-mono focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">Penalty / Other Charges (Rs.)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={(form.x || {}).penalty || ''}
                      onChange={(e) => handleExtraChange('penalty', e.target.value)}
                      placeholder="e.g. 0"
                      className="bg-amber-50/50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded p-2 text-slate-900 dark:text-slate-100 font-mono focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>
                </div>
              </div>

              {/* 2. Statutory Section Code & Prescribed Rates */}
              <div className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-xl border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-wrap items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-2 gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-xs">
                    <Percent className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                    <span>Statutory Section Code &amp; Prescribed Rates</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full border bg-white shadow-xs text-slate-700">
                      {is2025 ? '✨ Income-tax Act, 2025' : '📜 Income-tax Act, 1961'}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Applicable to Form {fm.f}
                    </span>
                  </div>
                </div>

                {/* Anti-mixing Warning Alert with 1-Click Fix */}
                {!sectionValidation.isCompliant && (
                  <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-center justify-between text-xs text-amber-900 shadow-xs">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                      <div>
                        <span className="font-bold">Regime Mismatch:</span> Section <strong>{activeSecCode}</strong> belongs to <strong>{sectionValidation.currentRegime === 'ACT_1961' ? 'IT Act, 1961' : sectionValidation.currentRegime === 'ACT_2025' ? 'IT Act, 2025' : 'Unknown Act'}</strong>. For {is2025 ? 'TY' : 'FY'} {form.fy}, <strong>{governingAct.actName}</strong> governs.
                      </div>
                    </div>
                    {sectionValidation.suggestedCode && (
                      <button
                        type="button"
                        onClick={() => handleSectionChange(sectionValidation.suggestedCode!)}
                        className="px-2.5 py-1 bg-[#0f2145] text-white rounded text-xs font-semibold hover:bg-[#600b1d] transition flex items-center gap-1 shadow-sm whitespace-nowrap ml-3 cursor-pointer"
                      >
                        <span>Fix ➔ Sec {sectionValidation.suggestedCode}</span>
                      </button>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800">
                        Select Section Code *
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {is2025 ? '2025 Act Codes (300/400s)' : '1961 Act Codes (190/200s)'}
                      </span>
                    </div>
                    <select
                      value={activeSecCode}
                      onChange={(e) => handleSectionChange(e.target.value)}
                      className={`bg-white border rounded p-2 text-slate-900 font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none cursor-pointer ${
                        !sectionValidation.isCompliant ? 'border-amber-400 bg-amber-50/40' : 'border-slate-300'
                      }`}
                    >
                      {availableSections.map((sec) => (
                        <option key={sec.code} value={sec.code}>
                          Section {sec.code} – {sec.name} ({sec.defaultRate})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-800">Prescribed Rate</span>
                    <select
                      value={form.x?.secRate || activeSectionDef?.defaultRate || ''}
                      onChange={(e) => handleExtraChange('secRate', e.target.value)}
                      className="bg-white border border-slate-300 rounded p-2 text-slate-900 font-mono font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none cursor-pointer"
                    >
                      {activeSectionDef?.rates.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {activeSectionDef && (
                  <div className="p-3 bg-white/90 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 text-xs space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <span className="font-bold text-[#0f2145] dark:text-[#f5d061] text-xs">
                        Section {activeSectionDef.code}: {activeSectionDef.name}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10.5px] font-semibold text-slate-600 bg-rose-50 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                          Threshold: {activeSectionDef.threshold}
                        </span>
                        <span className="text-[10.5px] font-semibold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          Rate: {activeSectionDef.defaultRate}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11.5px] text-slate-600 leading-relaxed">
                      {activeSectionDef.description}
                    </p>
                    <div className="pt-2 border-t border-slate-200/60 flex flex-wrap items-center justify-between text-[10.5px] text-slate-500 gap-1.5">
                      <span className="font-mono">
                        {is2025 ? (
                          <>Counterpart in IT Act 1961: <strong className="text-slate-800">Sec {activeSectionDef.correspondingCode}</strong></>
                        ) : (
                          <>Counterpart in IT Act 2025: <strong className="text-slate-800">Sec {activeSectionDef.correspondingCode}</strong></>
                        )}
                      </span>
                      <span>Chapter: {activeSectionDef.chapter}</span>
                      <span className="text-slate-400">CBDT: {activeSectionDef.cbdtNotification}</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Period & Form Key Fields */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
                  <span className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider">
                    Return Period &amp; Form
                  </span>
                  {primaryConflict && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        Conflict: Existing {primaryConflict.status} record
                      </span>
                      <button
                        type="button"
                        onClick={() => handleViewExistingClick(primaryConflict)}
                        className="font-bold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                      >
                        View Existing
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">
                      {yearMode === 'ty' ? 'Tax Year (TY) *' : 'Financial Year (FY) *'}
                    </span>
                    <select
                      value={form.fy}
                      onChange={(e) => handlePeriodOrFormChange('fy', e.target.value)}
                      className={`bg-amber-50/50 border rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer font-medium ${
                        primaryConflict ? 'border-amber-400 ring-1 ring-amber-300/60' : 'border-slate-300'
                      }`}
                    >
                      {yearMode === 'ty' ? (
                        TYS.filter((t) => t !== 'N/A').map((y) => (
                          <option key={y} value={y}>
                            TY {y} (IT Act 2025)
                          </option>
                        ))
                      ) : (
                        FYS.map((y) => (
                          <option key={y} value={y}>
                            FY {y} (IT Act 1961)
                          </option>
                        ))
                      )}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Quarter *</span>
                    <select
                      value={form.q}
                      onChange={(e) =>
                        handlePeriodOrFormChange('q', e.target.value as QuarterKey)
                      }
                      className={`bg-amber-50/50 border rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer font-medium ${
                        primaryConflict ? 'border-amber-400 ring-1 ring-amber-300/60' : 'border-slate-300'
                      }`}
                    >
                      {QK.map((q) => (
                        <option key={q} value={q}>
                          {q} ({qInfo(q, fy0).short})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Form *</span>
                    <select
                      value={form.form}
                      onChange={(e) => handlePeriodOrFormChange('form', e.target.value)}
                      className={`bg-amber-50/50 border rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer font-medium ${
                        primaryConflict ? 'border-amber-400 ring-1 ring-amber-300/60' : 'border-slate-300'
                      }`}
                    >
                      {FORMS.map((f) => (
                        <option key={f.f} value={f.f}>
                          Form {f.f} – {f.d}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Recurring Rule Toggle (Shown when creating a new record) */}
                {isNew && (
                  <div className="mt-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/50 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <Repeat className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold text-slate-900 dark:text-slate-100 text-xs">
                            Recurring Rule — Schedule All 4 Quarters (Q1–Q4) of {yearMode === 'ty' ? 'TY' : 'FY'} {form.fy}
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            When enabled, saving this record automatically creates clean &ldquo;Not Started&rdquo; returns for the remaining quarters of {yearMode === 'ty' ? 'TY' : 'FY'} {form.fy} with Rule 31A / 31AA due dates.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={recurringRuleEnabled}
                        data-testid="recurring-rule-toggle"
                        onClick={() => setRecurringRuleEnabled((prev) => !prev)}
                        className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
                          recurringRuleEnabled
                            ? 'bg-[#881337] border-[#881337] text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:border-[#881337]'
                        }`}
                      >
                        <span
                          className={`w-7 h-4 rounded-full relative transition-colors ${
                            recurringRuleEnabled ? 'bg-rose-950/60' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        >
                          <span
                            className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${
                              recurringRuleEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                            }`}
                          />
                        </span>
                        <span>{recurringRuleEnabled ? 'Recurring Rule: ON' : 'Recurring Rule: OFF'}</span>
                      </button>
                    </div>

                    {recurringRuleEnabled && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                        <div className="font-mono tabular-nums">
                          <strong>Will Save ({recurringSchedulePreview.recordsToSave.length}):</strong>{' '}
                          {recurringSchedulePreview.recordsToSave
                            .map((r) => `${r.q} (Due ${fmtD(r.due)})`)
                            .join(' · ')}
                        </div>
                        {recurringSchedulePreview.skippedQuarters.length > 0 && (
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            Skipped {recurringSchedulePreview.skippedQuarters.map((s) => s.q).join(', ')} (already exist)
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 4. Status, Filing & Receipt No */}
              <div>
                <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
                  Status &amp; Submission Tracking
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Status *</span>
                    <select
                      value={form.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer font-bold"
                    >
                      {STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Prepared Date</span>
                    <input
                      type="date"
                      value={form.prep || ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, prep: e.target.value }))
                      }
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Date of Filing</span>
                    <input
                      type="date"
                      value={form.filed || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        setForm((prev) => ({ ...prev, filed: val }));
                        setSimulatedFilingDate(val);
                      }}
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-bold"
                    />
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700 flex items-center justify-between">
                      <span>Ack / Receipt No</span>
                      <span className="text-[10px] text-slate-400">15 Digits</span>
                    </span>
                    <input
                      type="text"
                      maxLength={15}
                      value={form.ack || ''}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, ack: e.target.value }))
                      }
                      placeholder="e.g. 010123456789012"
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-mono font-medium"
                    />
                  </label>
                </div>
              </div>

              {/* 5. Statement Financial Details */}
              <div>
                <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-3">
                  {fm.tcs ? 'TCS Statement Details' : 'TDS Statement Details'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {XF_FIELDS.map(([k, l, t, opts]) => {
                    const label = xLabel(k, l, fm);
                    const value = (form.x || {})[k] || '';

                    if (t === 'sel' && opts) {
                      return (
                        <label key={k} className="flex flex-col gap-1">
                          <span className="font-semibold text-slate-700">{label}</span>
                          <select
                            value={value}
                            onChange={(e) => handleExtraChange(k, e.target.value)}
                            className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
                          >
                            <option value="">— Select —</option>
                            {opts.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                      );
                    }

                    return (
                      <label key={k} className="flex flex-col gap-1">
                        <span className="font-semibold text-slate-700">{label}</span>
                        <input
                          type="text"
                          inputMode={t === 'money' ? 'decimal' : 'text'}
                          value={value}
                          onChange={(e) => handleExtraChange(k, e.target.value)}
                          placeholder={t === 'money' ? 'e.g. 25000' : ''}
                          className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#d4af37] focus:outline-none font-medium"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DEDICATED SECTION 234E & INTEREST CALCULATOR */}
          {activeTab === 'calculator' && (
            <div className="space-y-6">
              {/* Top Banner Explaining Section 234E & 201(1A) */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-300 space-y-2">
                <div className="flex items-center gap-2">
                  <Calculator className="w-5 h-5 text-[#0f2145] dark:text-[#f5d061]" />
                  <h4 className="text-sm font-bold text-[#0f2145] dark:text-[#f5d061]">
                    Dedicated Statutory Section 234E Fee &amp; Delay Interest Calculator
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Computes statutory default fees under <strong>Section 234E</strong> (at ₹200 per day of delay up to the total TDS amount) and <strong>Section 201(1A)</strong> (at 1.5% per month or part of a month for delay in depositing challans into the Central Government account).
                </p>
              </div>

              {/* Input Dates for Calculation */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="font-bold text-slate-800 uppercase tracking-wider text-xs flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
                    <span>Calculation Dates &amp; Tax Input</span>
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Uses current filing dates as input
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Statutory Due Date *</span>
                    <input
                      type="date"
                      value={effectiveDue}
                      onChange={(e) => {
                        setForm((prev) => ({
                          ...prev,
                          due: e.target.value,
                          dueCustom: true,
                        }));
                      }}
                      className="bg-slate-50 dark:bg-slate-900/60 border border-rose-200 rounded p-2 text-rose-900 font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400">Rule 31A / ICAI deadline</span>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Actual / Proposed Filing Date *</span>
                    <input
                      type="date"
                      value={simulatedFilingDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSimulatedFilingDate(val);
                        setForm((prev) => ({ ...prev, filed: val }));
                      }}
                      className="bg-amber-50/70 border border-amber-300 rounded p-2 text-slate-900 font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-500">
                      {simLateFee.isLate ? (
                        <strong className="text-rose-600">Delayed by {simLateFee.daysLate} days</strong>
                      ) : (
                        <strong className="text-emerald-700">On-time ({Math.abs(gapDays)} days early)</strong>
                      )}
                    </span>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Deduction Date</span>
                    <input
                      type="date"
                      value={deductionDate}
                      onChange={(e) => setDeductionDate(e.target.value)}
                      className="bg-white border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400">Date TDS was deducted</span>
                  </label>

                  <label className="flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Challan Deposit Date</span>
                    <input
                      type="date"
                      value={challanDepositDate}
                      onChange={(e) => setChallanDepositDate(e.target.value)}
                      className="bg-white border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400">Challan paid in bank</span>
                  </label>

                  <label className="sm:col-span-2 flex flex-col gap-1">
                    <span className="font-semibold text-slate-700">Total Tax Deducted / Collected (₹)</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={(form.x || {})['amt'] || ''}
                      onChange={(e) => handleExtraChange('amt', e.target.value)}
                      placeholder="e.g. 50000"
                      className="bg-amber-50/50 border border-slate-300 rounded p-2 text-slate-900 font-mono font-bold focus:ring-1 focus:ring-[#0f2145] focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400">
                      Late fee u/s 234E cannot exceed this tax amount
                    </span>
                  </label>

                  {/* Quick What-if Simulation Chips */}
                  <div className="sm:col-span-2 flex flex-col justify-end gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-600 flex items-center gap-1">
                      <Sliders className="w-3.5 h-3.5 text-[#d4af37]" />
                      <span>Forecast What-If Date Scenarios:</span>
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const t = todayISO();
                          setSimulatedFilingDate(t);
                          setForm((prev) => ({ ...prev, filed: t }));
                        }}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-semibold border border-slate-300 cursor-pointer"
                      >
                        Today
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 7);
                          const isod = d.toISOString().slice(0, 10);
                          setSimulatedFilingDate(isod);
                          setForm((prev) => ({ ...prev, filed: isod }));
                        }}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-semibold border border-slate-300 cursor-pointer"
                      >
                        +7 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 15);
                          const isod = d.toISOString().slice(0, 10);
                          setSimulatedFilingDate(isod);
                          setForm((prev) => ({ ...prev, filed: isod }));
                        }}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-semibold border border-slate-300 cursor-pointer"
                      >
                        +15 Days
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const d = new Date();
                          d.setDate(d.getDate() + 30);
                          const isod = d.toISOString().slice(0, 10);
                          setSimulatedFilingDate(isod);
                          setForm((prev) => ({ ...prev, filed: isod }));
                        }}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-800 text-[10.5px] font-semibold border border-slate-300 cursor-pointer"
                      >
                        +30 Days
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* 1. SECTION 234E LATE FILING FEE CARD */}
              <div
                className={`p-4 rounded-xl border transition ${
                  simLateFee.isLate
                    ? 'bg-slate-50 dark:bg-slate-900/60 border-rose-300 shadow-xs'
                    : 'bg-emerald-50/70 border-emerald-300'
                }`}
              >
                <div className="flex items-center justify-between border-b pb-2 mb-3 border-slate-200">
                  <div className="flex items-center gap-2">
                    <ShieldAlert
                      className={`w-4 h-4 ${
                        simLateFee.isLate ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    />
                    <span className="font-bold uppercase tracking-wider text-xs text-slate-900">
                      Section 234E: Fee for Default in Furnishing Statement
                    </span>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      simLateFee.isLate
                        ? 'bg-rose-600 text-white'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {simLateFee.isLate ? 'Default Detected' : 'Compliant'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs mb-3">
                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Statutory Due Date
                    </span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {fmtD(effectiveDue)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Actual / Simulated Filing
                    </span>
                    <span
                      className={`font-mono font-bold text-sm ${
                        simLateFee.isLate ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {fmtD(simulatedFilingDate)}
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Days of Delay
                    </span>
                    <span
                      className={`font-mono font-bold text-sm ${
                        simLateFee.isLate ? 'text-rose-700' : 'text-emerald-700'
                      }`}
                    >
                      {simLateFee.daysLate > 0 ? `${simLateFee.daysLate} Day(s)` : '0 Days (On-Time)'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-amber-50 text-slate-900 border border-[#d4af37]/60 shadow-xs">
                    <span className="text-[10px] text-[#9a6b06] uppercase font-bold block">
                      Total Late Fee u/s 234E
                    </span>
                    <span className="font-mono font-extrabold text-base text-[#1e3a8a]">
                      {money(simLateFee.fee234e)}
                    </span>
                  </div>
                </div>

                <div className="p-2.5 bg-white/90 rounded border border-slate-200 text-[11.5px] text-slate-700 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <strong>Statutory Calculation:</strong> {simLateFee.explanation}
                    {parsedTaxAmt > 0 && simLateFee.fee234e === parsedTaxAmt && (
                      <span className="ml-1 text-amber-700 font-semibold">
                        (Capped at total TDS of {money(parsedTaxAmt)} u/s 234E proviso)
                      </span>
                    )}
                  </div>

                  {simLateFee.fee234e > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyLateFee}
                      className="px-3 py-1 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply {money(simLateFee.fee234e)} to Record</span>
                    </button>
                  )}
                </div>

                {/* Section 271H penalty alert if > 365 days */}
                {simLateFee.penalty271hApplicable && (
                  <div className="mt-3 p-3 bg-red-100 border-2 border-red-500 rounded-lg text-red-950 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <strong className="block">Section 271H Penalty Warning (Delay exceeds 1 year):</strong>
                      <span>Failure to deliver statement within one year attracts an Assessing Officer penalty of <strong>₹10,000 up to ₹1,00,000</strong>.</span>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. SECTION 201(1A) CHALLAN DELAY INTEREST CARD */}
              <div
                className={`p-4 rounded-xl border transition ${
                  challanPenalty.isDelayed
                    ? 'bg-amber-50/80 border-amber-300 shadow-xs'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between border-b pb-2 mb-3 border-slate-200">
                  <div className="flex items-center gap-2">
                    <Clock
                      className={`w-4 h-4 ${
                        challanPenalty.isDelayed ? 'text-amber-700' : 'text-slate-500'
                      }`}
                    />
                    <span className="font-bold uppercase tracking-wider text-xs text-slate-900">
                      Section 201(1A): Interest on Delay in Depositing TDS
                    </span>
                  </div>

                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      challanPenalty.isDelayed
                        ? 'bg-amber-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {challanPenalty.isDelayed ? 'Deposit Delayed' : 'No Delay / Untracked'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs mb-3">
                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Deduction Date
                    </span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {fmtD(deductionDate) || '—'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Statutory Deposit Due
                    </span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {fmtD(challanPenalty.statutoryDueDate) || '7th of next month'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-white border border-slate-200">
                    <span className="text-[10px] text-slate-500 uppercase font-bold block">
                      Months / Part of Month
                    </span>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {challanPenalty.monthsOfDelay} Month(s) @ 1.5%
                    </span>
                  </div>

                  <div className="p-2.5 rounded bg-amber-50 text-slate-900 border border-[#d4af37]/60 shadow-xs">
                    <span className="text-[10px] text-[#9a6b06] uppercase font-bold block">
                      Interest u/s 201(1A)
                    </span>
                    <span className="font-mono font-extrabold text-base text-[#1e3a8a]">
                      {money(challanPenalty.interestDue)}
                    </span>
                  </div>
                </div>

                <div className="p-2.5 bg-white/90 rounded border border-slate-200 text-[11.5px] text-slate-700 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <strong>Statutory Calculation:</strong> {challanPenalty.explanation}
                  </div>

                  {challanPenalty.interestDue > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyChallanInterest}
                      className="px-3 py-1 rounded bg-[#1d4ed8] hover:bg-[#1e40af] text-white font-bold text-xs cursor-pointer shadow-xs flex items-center gap-1"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Apply {money(challanPenalty.interestDue)} to Record</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3. COMBINED TOTAL STATUTORY LIABILITY CARD */}
              <div className="bg-gradient-to-r from-[#fffdf7] via-white to-amber-50 text-slate-900 border-2 border-[#d4af37] p-4 sm:p-5 rounded-xl shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase tracking-wider font-bold text-[#9a6b06] block">
                      Total Statutory Settlement Liability
                    </span>
                    <div className="text-xl sm:text-2xl font-black font-mono text-[#1e3a8a]">
                      {money(parsedTaxAmt + simLateFee.fee234e + challanPenalty.interestDue)}
                    </div>
                    <div className="text-xs text-slate-600">
                      Principal TDS: <strong className="text-slate-900">{money(parsedTaxAmt)}</strong> + Late Fee (234E): <strong className="text-slate-900">{money(simLateFee.fee234e)}</strong> + Interest (201(1A)): <strong className="text-slate-900">{money(challanPenalty.interestDue)}</strong>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApplyBoth}
                      className="px-4 py-2 rounded-lg bg-[#d4af37] hover:bg-[#e5c158] text-slate-950 font-extrabold text-xs transition cursor-pointer shadow-sm flex items-center gap-1.5"
                    >
                      <Sparkles className="w-4 h-4 text-slate-950" />
                      <span>Apply Both (Fee + Interest) to Return</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: REMARKS & INTERNAL NOTES */}
          {activeTab === 'notes' && (
            <div className="space-y-6">
              {/* Pre-defined Text Templates for Fast Entry */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-300 space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 uppercase tracking-wider text-xs">
                    <Sparkles className="w-4 h-4 text-[#d4af37]" />
                    <span>Pre-defined Text Templates for Common Filing Notes</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    Click any chip to insert into Remarks or Notes
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {activeTemplates.map((tmpl) => (
                    <button
                      key={tmpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tmpl)}
                      className="px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-300 hover:border-[#0f2145] text-slate-800 hover:text-[#0f2145] dark:text-[#f5d061] font-semibold text-[11px] transition cursor-pointer shadow-2xs flex items-center gap-1 active:scale-95"
                      title={`Insert into ${tmpl.target}: "${tmpl.text}"`}
                    >
                      <span>{tmpl.label}</span>
                      <span className="text-[9px] text-slate-400 uppercase font-mono">({tmpl.target})</span>
                    </button>
                  ))}
                </div>

                {onSaveTemplates && (
                  <div className="pt-3 border-t border-slate-200 space-y-2">
                    <div className="text-[11px] font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wide">
                      Add / Save Custom Editable Template
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        value={newTplLabel}
                        onChange={(e) => setNewTplLabel(e.target.value)}
                        placeholder="Button Label (e.g. Client Confirmed)"
                        className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                      />
                      <select
                        value={newTplTarget}
                        onChange={(e) => setNewTplTarget(e.target.value as 'remarks' | 'notes')}
                        className="bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                      >
                        <option value="remarks">Target: Remarks</option>
                        <option value="notes">Target: Notes</option>
                      </select>
                      <input
                        type="text"
                        value={newTplText}
                        onChange={(e) => setNewTplText(e.target.value)}
                        placeholder="Template body text..."
                        className="sm:col-span-2 bg-white border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (!newTplLabel.trim() || !newTplText.trim()) return;
                        const updated = [
                          ...activeTemplates,
                          { id: `tpl-${uid()}`, label: newTplLabel.trim(), target: newTplTarget, text: newTplText.trim() },
                        ];
                        onSaveTemplates(updated);
                        setNewTplLabel('');
                        setNewTplText('');
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#0f2145] hover:bg-[#162d59] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Save Template to Library</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Remarks (Statutory & Client Reports) */}
              <div>
                <div className="text-xs font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider pb-1.5 border-b border-slate-200 dark:border-slate-800 mb-2 flex items-center justify-between">
                  <span>Remarks (Statutory &amp; Client Reports)</span>
                  <span className="text-[10px] text-slate-400 font-normal">Appears on client dossiers</span>
                </div>
                <label className="flex flex-col gap-1">
                  <textarea
                    rows={3}
                    value={form.remarks}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, remarks: e.target.value }))
                    }
                    placeholder="Enter statutory filing remarks, challan serial numbers, TRACES justification, or client notes..."
                    className="bg-slate-50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none resize-y"
                  />
                  <span className="text-[10.5px] text-slate-500">
                    Notes printed on executive summary and client compliance dossiers.
                  </span>
                </label>
              </div>

              {/* Internal Notes / Comments */}
              <div>
                <div className="text-xs font-bold text-slate-800 uppercase tracking-wider pb-1.5 border-b border-slate-200 mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-800">
                    <MessageSquare className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
                    Internal Notes &amp; Comments
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal lowercase tracking-normal">
                    (internal audit use)
                  </span>
                </div>
                <label className="flex flex-col gap-1">
                  <textarea
                    rows={3}
                    value={form.notes}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, notes: e.target.value }))
                    }
                    placeholder="Internal office notes, preparer instructions, client follow-up reminders, or verification checklist..."
                    className="bg-slate-50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none resize-y"
                  />
                  <span className="text-[10.5px] text-slate-500">
                    Saved with this filing record to maintain an internal audit trail and team commentary.
                  </span>
                </label>
              </div>
            </div>
          )}

          {/* TAB 4: BULK DUPLICATE / RECURRING QUARTER SETUP */}
          {activeTab === 'recurring' && (() => {
            const templateForClone: FilingRecord = {
              ...form,
              x: {
                ...(form.x || {}),
                secCode: activeSecCode,
                secRate: form.x?.secRate || activeSectionDef?.defaultRate || '',
              },
            };
            const preview = buildRecurringQuarterFilings({
              template: templateForClone,
              targetQuarters: bulkQuarters,
              targetForms: bulkForms,
              existingRecords,
              skipDuplicates: bulkSkipDuplicates,
              resetSubmissionFields: bulkResetSubmission,
              carrySectionAndAmounts: bulkCarrySection,
              includeRemarks: bulkIncludeRemarks,
            });

            const toggleQ = (q: QuarterKey) => {
              setBulkQuarters((prev) =>
                prev.includes(q) ? prev.filter((item) => item !== q) : [...prev, q]
              );
            };
            const toggleForm = (f: string) => {
              setBulkForms((prev) => {
                if (prev.includes(f)) {
                  return prev.length === 1 ? prev : prev.filter((item) => item !== f);
                }
                return [...prev, f];
              });
            };

            const handleExecuteBulkClone = () => {
              if (!form.code) {
                setError('Please select a deductor before cloning recurring filings.');
                return;
              }
              if (preview.created.length === 0) {
                notify(
                  'All selected quarter-form combinations already exist for this deductor and FY.',
                  'warning'
                );
                return;
              }
              const summary = `Cloned ${preview.created.length} recurring return(s) for ${
                currentDeductor.name || form.code
              } (FY ${form.fy})${
                preview.skipped.length > 0 ? ` · Skipped ${preview.skipped.length} existing` : ''
              }`;
              if (onBulkSave) {
                onBulkSave(preview.created, summary);
              } else {
                preview.created.forEach((rec) => onSave(rec));
              }
            };

            return (
              <div className="space-y-5">
                {/* Source Summary Banner */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-[#881337] dark:text-rose-300 flex items-center gap-1.5">
                      <Repeat className="w-4 h-4" />
                      <span>One-Click Recurring Quarter Setup</span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Deductor:{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {currentDeductor.name || form.code || 'Unselected'} ({form.code || '—'})
                      </strong>
                      {' · '}FY <strong className="font-mono">{form.fy}</strong>
                      {' · '}Section <strong className="font-mono">{activeSecCode || '—'}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBulkQuarters(['Q1', 'Q2', 'Q3', 'Q4'])}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-[#881337] cursor-pointer"
                    >
                      All 4 Quarters (Q1–Q4)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const idx = QK.indexOf(form.q);
                        setBulkQuarters(QK.slice(Math.min(idx + 1, 3)));
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 font-semibold hover:border-[#881337] cursor-pointer"
                    >
                      Remaining Quarters
                    </button>
                  </div>
                </div>

                {/* Target Quarters Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      1. Select Target Quarters (Auto-computes Rule 31A / 31AA Due Dates)
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">
                      {bulkQuarters.length} of 4 selected
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {QK.map((q) => {
                      const info = qInfo(q, fy0);
                      const checked = bulkQuarters.includes(q);
                      const due = tdsDue(q, fy0, bulkForms[0] || form.form);
                      const existingConflictForQ = existingRecords.find(
                        (r) =>
                          r.code === form.code &&
                          r.fy === form.fy &&
                          r.q === q &&
                          bulkForms.some((f) => r.form === f)
                      );
                      return (
                        <div
                          key={q}
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleQ(q)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleQ(q);
                            }
                          }}
                          className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                            checked
                              ? 'border-[#881337] bg-[#fff1f2]/60 dark:bg-rose-950/30 dark:border-rose-500'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900 dark:text-slate-100">{q}</span>
                            <span
                              className={`w-4 h-4 rounded border flex items-center justify-center ${
                                checked
                                  ? 'bg-[#881337] border-[#881337] text-white'
                                  : 'border-slate-300 dark:border-slate-600'
                              }`}
                            >
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {info.short}
                          </div>
                          <div className="text-[11px] font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300 mt-1">
                            Due: {fmtD(due)}
                          </div>
                          {existingConflictForQ && (
                            <div className="mt-1.5 flex items-center justify-between gap-1 text-[10px]">
                              <span className="font-semibold text-amber-700 dark:text-amber-400">
                                {bulkSkipDuplicates ? 'Exists (Will Skip)' : 'Exists (Duplicate)'}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleViewExistingClick(existingConflictForQ);
                                }}
                                className="font-bold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                              >
                                View Existing
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Target Return Forms Selection */}
                <div className="space-y-2">
                  <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    2. Forms to Generate for Selected Quarters
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {FORMS.map((fmItem) => {
                      const active = bulkForms.includes(fmItem.f);
                      return (
                        <button
                          key={fmItem.f}
                          type="button"
                          onClick={() => toggleForm(fmItem.f)}
                          className={`text-left rounded-lg border p-2.5 transition cursor-pointer ${
                            active
                              ? 'border-[#0f2145] bg-slate-100 dark:bg-slate-800 dark:border-amber-400'
                              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-bold text-slate-900 dark:text-slate-100">
                            <span>{fmItem.f}</span>
                            {active && <Check className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {fmItem.d}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900">
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                    <input
                      type="checkbox"
                      checked={bulkSkipDuplicates}
                      onChange={(e) => setBulkSkipDuplicates(e.target.checked)}
                    />
                    <span>Skip existing deductor + quarter + form records</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                    <input
                      type="checkbox"
                      checked={bulkResetSubmission}
                      onChange={(e) => setBulkResetSubmission(e.target.checked)}
                    />
                    <span>Reset status to &ldquo;Not Started&rdquo; &amp; clear Ack/Dates</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                    <input
                      type="checkbox"
                      checked={bulkCarrySection}
                      onChange={(e) => setBulkCarrySection(e.target.checked)}
                    />
                    <span>Carry TDS section code, rate &amp; estimated amount</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                    <input
                      type="checkbox"
                      checked={bulkIncludeRemarks}
                      onChange={(e) => setBulkIncludeRemarks(e.target.checked)}
                    />
                    <span>Include remarks &amp; internal office notes</span>
                  </label>
                </div>

                {/* Execution Preview & One-Click Action */}
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      Ready to Create:{' '}
                      <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                        {preview.created.length} Filing Record(s)
                      </span>
                      {preview.skipped.length > 0 && (
                        <span className="text-slate-500 dark:text-slate-400 font-normal">
                          {' · '}
                          {preview.skipped.length} existing skipped
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400">
                      {preview.created.length > 0
                        ? preview.created.map((r) => `${r.q} (${r.form.split(' ')[0]} · Due ${fmtD(r.due)})`).join(', ')
                        : 'Select at least one missing quarter or form above.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExecuteBulkClone}
                    disabled={preview.created.length === 0 || !form.code}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#881337] hover:bg-[#9f1239] disabled:opacity-45 text-white font-bold text-xs cursor-pointer transition whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Clone Across Selected Quarters ({preview.created.length})</span>
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Footer Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Current Status:</span>
              <strong className="text-slate-800 dark:text-slate-200">{form.status}</strong>
              <span>·</span>
              <span>Due:</span>
              <strong
                className={`font-mono tabular-nums ${
                  dueDateWarning.level === 'overdue'
                    ? 'text-rose-700 dark:text-rose-400'
                    : dueDateWarning.level === 'due_today' || dueDateWarning.level === 'due_soon'
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-[#0f2145] dark:text-[#f5d061]'
                }`}
              >
                {fmtD(effectiveDue)}
              </strong>
              {dueDateWarning.level === 'overdue' && (
                <span className="font-semibold text-rose-700 dark:text-rose-400 font-mono tabular-nums">
                  ({Math.abs(dueDateWarning.daysUntilDue)}d overdue)
                </span>
              )}
              {(dueDateWarning.level === 'due_today' || dueDateWarning.level === 'due_soon') && (
                <span className="font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                  ({dueDateWarning.daysUntilDue === 0 ? 'Due today' : `${dueDateWarning.daysUntilDue}d left`})
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {activeTab !== 'recurring' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('recurring')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-[#881337]/40 text-[#881337] dark:text-rose-300 hover:bg-[#fff1f2] dark:hover:bg-rose-950/30 transition cursor-pointer font-semibold"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Bulk Duplicate Quarters</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-md bg-[#0f2145] text-white hover:bg-[#162d59] transition font-bold shadow-sm cursor-pointer whitespace-nowrap shrink-0"
              >
                {isNew && recurringRuleEnabled && recurringSchedulePreview.scheduledCount > 0
                  ? `Save & Schedule All Quarters (${recurringSchedulePreview.recordsToSave.length})`
                  : 'Save Filing'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
