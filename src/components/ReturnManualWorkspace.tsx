import React, { useState, useEffect, useMemo } from 'react';
import {
  Deductor,
  FilingRecord,
  QuarterKey,
  ChallanRow,
  DeducteeRow,
  FormDefinition,
} from '../types';
import {
  QK,
  FORMS,
  STATUSES,
  formOf,
  qInfo,
  tdsDue,
  fmtD,
  todayISO,
  dLabel,
  uid,
  money,
  TDS_SECTIONS,
  TdsSectionDef,
  sectionsForForm,
  is2025Act,
  getGoverningActInfo,
  getSectionsForRegime,
  mapOldToNewSection,
  mapNewToOldSection,
  mapSectionByRegime,
  validateSectionForRegime,
  FILING_NOTE_TEMPLATES,
  FilingNoteTemplate,
  calcChallanDelayInterest,
  calcLateFilingFee,
  validateTan,
  validateFilingDates,
  BANK_NAMES,
  MAJOR_HEADS,
  MINOR_HEADS,
  CHALLAN_PAYMENT_TYPES,
  CHALLAN_STATUSES,
  DEDUCTEE_TYPES,
  RESIDENTIAL_STATUSES,
  PAN_STATUSES,
  DEDUCTION_TYPES,
  DEDUCTION_TIMINGS,
  getNatureOfPaymentForSection,
  calcDeducteeTdsRate,
  calcSingleChallanAllocated,
  validateSingleChallan,
  validateSingleDeductee,
  ayOf,
} from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  Building2,
  Calendar,
  Clock,
  Plus,
  Trash2,
  Save,
  Check,
  FileCheck2,
  Receipt,
  Users,
  AlertTriangle,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  MessageSquare,
  FileText,
  Printer,
  ChevronLeft,
  Percent,
  ShieldAlert,
  Sparkles,
  ArrowRight,
  Scale,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Landmark,
  Link2,
  XCircle,
  CheckCircle,
  Coins,
} from 'lucide-react';

interface ReturnManualWorkspaceProps {
  selectedClientCode: string;
  selectedQuarter: QuarterKey;
  selectedForm: string;
  selectedFy: string;
  yearMode?: 'fy' | 'ty';
  deductors: Deductor[];
  records: FilingRecord[];
  onSaveRecord: (updatedRecord: FilingRecord) => void;
  onChangeClient: (clientCode: string) => void;
  onChangeQuarter: (quarter: QuarterKey) => void;
  onChangeForm: (form: string) => void;
  onCloseWorkspace?: () => void;
  onPrintReturn?: (record: FilingRecord) => void;
}

export const ReturnManualWorkspace: React.FC<ReturnManualWorkspaceProps> = ({
  selectedClientCode,
  selectedQuarter,
  selectedForm,
  selectedFy,
  yearMode = 'fy',
  deductors,
  records,
  onSaveRecord,
  onChangeClient,
  onChangeQuarter,
  onChangeForm,
  onCloseWorkspace,
  onPrintReturn,
}) => {
  const { notify, confirmAction } = useUiFeedback();
  const currentDeductor = deductors.find((d) => d.code === selectedClientCode) || deductors[0];
  const activeClientCode = currentDeductor ? currentDeductor.code : selectedClientCode;
  const fy0 = parseInt(selectedFy, 10) || 2026;
  const currentQInfo = qInfo(selectedQuarter, fy0);
  const statutoryDue = tdsDue(selectedQuarter, fy0, selectedForm);
  const formDef: FormDefinition = formOf(selectedForm);

  // Identify governing law regime: Income-tax Act, 1961 vs Income-tax Act, 2025
  const is2025 = useMemo(() => is2025Act(selectedFy, yearMode), [selectedFy, yearMode]);
  const governingAct = useMemo(() => getGoverningActInfo(selectedFy, yearMode), [selectedFy, yearMode]);

  // Available statutory sections for this return form and active regime
  const availableSections = useMemo(() => {
    return getSectionsForRegime(selectedForm, is2025);
  }, [selectedForm, is2025]);

  // Default section code based on form and governing Act
  const defaultSectionCode = useMemo(() => {
    if (formDef.tcs) return is2025 ? '406C(1)' : '206C(1)';
    if (selectedForm.includes('24Q')) return is2025 ? '392' : '192';
    if (selectedForm.includes('27Q')) return is2025 ? '395' : '195';
    return is2025 ? '394C' : '194C';
  }, [selectedForm, formDef.tcs, is2025]);

  // Find existing record for this client, FY, Quarter and Form
  const existingRecord = records.find(
    (r) =>
      r.code === activeClientCode &&
      r.fy === selectedFy &&
      r.q === selectedQuarter &&
      r.form === selectedForm
  );

  // Local state for active editing
  const [recordId, setRecordId] = useState<string>(existingRecord?.id || uid());
  const [status, setStatus] = useState<any>(existingRecord?.status || 'In Preparation');
  const [due, setDue] = useState<string>(existingRecord?.due || statutoryDue);
  const [dueCustom, setDueCustom] = useState<boolean>(existingRecord?.dueCustom || false);
  const [prep, setPrep] = useState<string>(existingRecord?.prep || todayISO());
  const [filed, setFiled] = useState<string>(existingRecord?.filed || '');
  const [ack, setAck] = useState<string>(existingRecord?.ack || '');
  const [stmtType, setStmtType] = useState<string>(existingRecord?.x?.stmt || 'Regular');
  const [token, setToken] = useState<string>(existingRecord?.x?.token || '');
  const [remarks, setRemarks] = useState<string>(existingRecord?.remarks || '');
  const [notes, setNotes] = useState<string>(existingRecord?.notes || '');

  // Active section code conforming to the governing Act
  const [activeSecCode, setActiveSecCode] = useState<string>(() => {
    const raw = existingRecord?.x?.secCode;
    if (raw) return mapSectionByRegime(raw, is2025);
    return availableSections[0] ? availableSections[0].code : defaultSectionCode;
  });
  const [activeSecRate, setActiveSecRate] = useState<string>(() => {
    return existingRecord?.x?.secRate || (availableSections[0] ? availableSections[0].defaultRate : '');
  });
  const [deductionDate, setDeductionDate] = useState<string>(() => {
    return existingRecord?.x?.dedDate || '';
  });
  const [challanDepositDate, setChallanDepositDate] = useState<string>(() => {
    return existingRecord?.x?.depDate || existingRecord?.filed || '';
  });
  const [deducteeSearch, setDeducteeSearch] = useState<string>('');
  const [deducteePage, setDeducteePage] = useState<number>(1);
  const [deducteePageSize, setDeducteePageSize] = useState<number>(50);

  // Helper factories for standardized default rows
  const createDefaultChallan = (sec: string = defaultSectionCode): ChallanRow => ({
    id: uid(),
    fy: selectedFy,
    ay: ayOf(selectedFy),
    taxAct: is2025 ? 'ACT_2025' : 'ACT_1961',
    majorHead: '0020',
    minorHead: '200',
    natureOfPayment: getNatureOfPaymentForSection(sec),
    section: sec,
    paymentType: 'Regular',
    bankName: 'State Bank of India',
    bsr: '',
    date: '',
    challanNo: '',
    tdsAmt: '',
    surch: '',
    cess: '',
    interest: '',
    fee234e: '',
    total: '',
    status: 'Paid',
  });

  const createDefaultDeductee = (sec: string = defaultSectionCode, defaultChallanId?: string): DeducteeRow => ({
    id: uid(),
    pan: '',
    name: '',
    deducteeType: 'Individual',
    residentialStatus: 'Resident',
    panStatus: 'Valid PAN',
    section: sec,
    natureOfPayment: getNatureOfPaymentForSection(sec),
    creditDate: '',
    paymentDate: '',
    amountPaid: '',
    rate: selectedForm.includes('24Q') ? 'Average' : calcDeducteeTdsRate(sec, 'Individual', 'Valid PAN', false),
    surchargeApplicable: 'Not Applicable',
    cessApplicable: 'Not Applicable',
    lowerDeductionCert: 'No',
    certNo: '',
    deductionType: 'Normal Rate',
    deductionTiming: 'At Payment',
    tdsDeducted: '',
    deductionDate: '',
    challanMapping: defaultChallanId || '',
    remarks: '',
  });

  // Challans state with standardized dropdown fields
  const [challans, setChallans] = useState<ChallanRow[]>(() => {
    if (existingRecord?.challans && existingRecord.challans.length > 0) {
      return existingRecord.challans.map((c) => ({
        ...createDefaultChallan(c.section || defaultSectionCode),
        ...c,
        section: mapSectionByRegime(c.section || defaultSectionCode, is2025),
        natureOfPayment: c.natureOfPayment || getNatureOfPaymentForSection(c.section || defaultSectionCode),
      }));
    }
    return [createDefaultChallan(defaultSectionCode)];
  });

  // Deductees state with standardized dropdown fields
  const [deductees, setDeductees] = useState<DeducteeRow[]>(() => {
    if (existingRecord?.deductees && existingRecord.deductees.length > 0) {
      return existingRecord.deductees.map((d) => ({
        ...createDefaultDeductee(d.section || defaultSectionCode),
        ...d,
        section: mapSectionByRegime(d.section || defaultSectionCode, is2025),
        natureOfPayment: d.natureOfPayment || getNatureOfPaymentForSection(d.section || defaultSectionCode),
      }));
    }
    return [createDefaultDeductee(defaultSectionCode, challans[0]?.id)];
  });

  // 1-Click Action: Auto-Map all return sections between 1961 Act and 2025 Act
  const handleConvertAllSectionsToActiveRegime = () => {
    setChallans((prev) =>
      prev.map((c) => {
        const mappedSec = mapSectionByRegime(c.section || defaultSectionCode, is2025);
        return {
          ...c,
          section: mappedSec,
          natureOfPayment: getNatureOfPaymentForSection(mappedSec),
        };
      })
    );
    setDeductees((prev) =>
      prev.map((d) => {
        const mappedSec = mapSectionByRegime(d.section || defaultSectionCode, is2025);
        const mappedRate = calcDeducteeTdsRate(mappedSec, d.deducteeType, d.panStatus, d.lowerDeductionCert === 'Yes');
        return {
          ...d,
          section: mappedSec,
          natureOfPayment: getNatureOfPaymentForSection(mappedSec),
          rate: mappedRate,
        };
      })
    );
    const newSecCode = mapSectionByRegime(activeSecCode, is2025);
    setActiveSecCode(newSecCode);
    const secDef = availableSections.find((s) => s.code === newSecCode);
    if (secDef) setActiveSecRate(secDef.defaultRate);
  };

  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [challanSaveFeedback, setChallanSaveFeedback] = useState<string>('');
  const [deducteeSaveFeedback, setDeducteeSaveFeedback] = useState<string>('');

  // Sync when client, quarter, form, selectedFy, or yearMode changes
  useEffect(() => {
    if (existingRecord) {
      setRecordId(existingRecord.id);
      setStatus(existingRecord.status);
      setDue(existingRecord.due || statutoryDue);
      setDueCustom(existingRecord.dueCustom || false);
      setPrep(existingRecord.prep || '');
      setFiled(existingRecord.filed || '');
      setAck(existingRecord.ack || '');
      setStmtType(existingRecord.x?.stmt || 'Regular');
      setToken(existingRecord.x?.token || '');
      setRemarks(existingRecord.remarks || '');
      setNotes(existingRecord.notes || '');

      const recSec = existingRecord.x?.secCode;
      if (recSec) {
        const mapped = mapSectionByRegime(recSec, is2025);
        setActiveSecCode(mapped);
      } else {
        setActiveSecCode(availableSections[0] ? availableSections[0].code : defaultSectionCode);
      }

      setChallans(
        existingRecord.challans && existingRecord.challans.length > 0
          ? existingRecord.challans.map((c) => ({
              ...createDefaultChallan(c.section || defaultSectionCode),
              ...c,
              section: c.section ? mapSectionByRegime(c.section, is2025) : defaultSectionCode,
              natureOfPayment: c.natureOfPayment || getNatureOfPaymentForSection(c.section || defaultSectionCode),
            }))
          : [createDefaultChallan(defaultSectionCode)]
      );
      setDeductees(
        existingRecord.deductees && existingRecord.deductees.length > 0
          ? existingRecord.deductees.map((d) => ({
              ...createDefaultDeductee(d.section || defaultSectionCode),
              ...d,
              section: d.section ? mapSectionByRegime(d.section, is2025) : defaultSectionCode,
              natureOfPayment: d.natureOfPayment || getNatureOfPaymentForSection(d.section || defaultSectionCode),
            }))
          : [createDefaultDeductee(defaultSectionCode)]
      );
    } else {
      setRecordId(uid());
      setStatus('In Preparation');
      setDue(statutoryDue);
      setDueCustom(false);
      setPrep(todayISO());
      setFiled('');
      setAck('');
      setStmtType('Regular');
      setToken('');
      setRemarks('');
      setNotes('');
      setActiveSecCode(availableSections[0] ? availableSections[0].code : defaultSectionCode);
      setActiveSecRate(availableSections[0] ? availableSections[0].defaultRate : '');
      const defC = createDefaultChallan(defaultSectionCode);
      setChallans([defC]);
      setDeductees([createDefaultDeductee(defaultSectionCode, defC.id)]);
    }
  }, [activeClientCode, selectedQuarter, selectedForm, selectedFy, is2025, defaultSectionCode, existingRecord]);

  // Calculations
  const parseNum = (val: string | undefined): number => {
    if (!val) return 0;
    const n = Number(String(val).replace(/,/g, ''));
    return isNaN(n) ? 0 : n;
  };

  const totalChallanTds = challans.reduce((sum, c) => sum + parseNum(c.tdsAmt || c.total), 0);
  const totalChallanFee = challans.reduce((sum, c) => sum + parseNum(c.fee234e), 0);
  const totalChallanDeposited = challans.reduce((sum, c) => {
    const tot = parseNum(c.total);
    if (tot > 0) return sum + tot;
    return (
      sum +
      parseNum(c.tdsAmt) +
      parseNum(c.surch) +
      parseNum(c.cess) +
      parseNum(c.interest) +
      parseNum(c.fee234e)
    );
  }, 0);

  const totalDeducteeTax = deductees.reduce((sum, d) => sum + parseNum(d.tdsDeducted), 0);
  const totalDeducteePaid = deductees.reduce((sum, d) => sum + parseNum(d.amountPaid), 0);

  const balanceDiff = totalChallanDeposited - totalDeducteeTax;

  const activeSectionDef = availableSections.find((s) => s.code === activeSecCode) || availableSections[0];

  // Real-time TAN validation
  const tanValidation = useMemo(() => {
    return validateTan(currentDeductor?.tan);
  }, [currentDeductor?.tan]);

  // Real-time Challan Payment Delay & Penalty u/s 201(1A)
  const challanPenalty = useMemo(() => {
    const effectiveDep = challanDepositDate || (challans[0]?.date ? challans[0].date : filed);
    return calcChallanDelayInterest(deductionDate, effectiveDep, totalChallanDeposited || totalDeducteeTax);
  }, [deductionDate, challanDepositDate, challans, filed, totalChallanDeposited, totalDeducteeTax]);

  // Real-time Return Filing Late Fee u/s 234E & Penalty u/s 271H
  const returnLateFee = useMemo(() => {
    return calcLateFilingFee(due || statutoryDue, filed, totalDeducteeTax || totalChallanDeposited);
  }, [due, statutoryDue, filed, totalDeducteeTax, totalChallanDeposited]);

  // Real-time Timeline Date Validation
  const dateValidation = useMemo(() => {
    return validateFilingDates({
      dueDate: due || statutoryDue,
      prepDate: prep,
      filedDate: filed,
      deductionDate: deductionDate,
      challanDate: challanDepositDate || (challans[0]?.date ? challans[0].date : ''),
    });
  }, [due, statutoryDue, prep, filed, deductionDate, challanDepositDate, challans]);

  // Apply pre-defined template notes
  const handleApplyTemplate = (tmpl: FilingNoteTemplate) => {
    if (tmpl.target === 'remarks') {
      setRemarks((prev) => (prev ? `${prev}\n${tmpl.text}` : tmpl.text));
    } else {
      setNotes((prev) => (prev ? `${prev}\n${tmpl.text}` : tmpl.text));
    }
  };

  // Quick apply Section 201(1A) interest into first challan row interest field
  const handleApplyChallanInterest = () => {
    if (challanPenalty.interestDue > 0 && challans.length > 0) {
      handleUpdateChallan(challans[0].id, 'interest', String(challanPenalty.interestDue));
    }
  };

  // Quick apply Section 234E late fee into first challan row fee field
  const handleApplyLateFee = () => {
    if (returnLateFee.fee234e > 0 && challans.length > 0) {
      handleUpdateChallan(challans[0].id, 'fee234e', String(returnLateFee.fee234e));
    }
  };

  // Real-time Independent Challan Validation
  const challanValidations = useMemo(() => {
    return challans.map((c) => validateSingleChallan(c, selectedFy, is2025, challans, deductees));
  }, [challans, selectedFy, is2025, deductees]);

  const allChallansCompliant = challanValidations.every((v) => v.isCompliant);
  const challanErrorsCount = challanValidations.reduce((sum, v) => sum + v.errors.length, 0);
  const challanWarningsCount = challanValidations.reduce((sum, v) => sum + v.warnings.length, 0);

  // Precompute challan allocated & available balances in O(N + M) instead of O(N*M^2) inside row renders
  const challanAvailableMap = useMemo(() => {
    const allocatedByChKey = new Map<string, number>();
    for (const d of deductees) {
      const key = d.challanMapping || '';
      if (!key) continue;
      allocatedByChKey.set(key, (allocatedByChKey.get(key) || 0) + parseNum(d.tdsDeducted));
    }
    const out = new Map<string, number>();
    for (const c of challans) {
      const alloc = (allocatedByChKey.get(c.id) || 0) + (c.challanNo && c.challanNo !== c.id ? (allocatedByChKey.get(c.challanNo) || 0) : 0);
      out.set(c.id, parseNum(c.total) - alloc);
    }
    return out;
  }, [challans, deductees]);

  // Real-time Independent Deductee Validation (keep indexed against full deductees array; fast per-row check)
  const deducteeValidations = useMemo(() => {
    // Only pass full deductees list when <= 500 to avoid O(N^2) inside validateSingleDeductee on 10,000+ records
    const dedForVal = deductees.length <= 500 ? deductees : [];
    return deductees.map((d) => validateSingleDeductee(d, is2025, challans, dedForVal));
  }, [deductees, is2025, challans]);

  const allDeducteesCompliant = deducteeValidations.every((v) => v.isCompliant);
  const deducteeErrorsCount = deducteeValidations.reduce((sum, v) => sum + v.errors.length, 0);
  const deducteeWarningsCount = deducteeValidations.reduce((sum, v) => sum + v.warnings.length, 0);

  const filteredDeducteeEntries = useMemo(() => {
    const q = deducteeSearch.trim().toLowerCase();
    const entries: Array<{ d: DeducteeRow; idx: number }> = [];
    for (let i = 0; i < deductees.length; i++) {
      const d = deductees[i];
      if (!q || `${d.name} ${d.pan} ${d.section} ${d.paymentDate} ${d.challanMapping || ''}`.toLowerCase().includes(q)) {
        entries.push({ d, idx: i });
      }
    }
    return entries;
  }, [deductees, deducteeSearch]);

  const totalDeducteePages = Math.max(1, Math.ceil(filteredDeducteeEntries.length / deducteePageSize));
  const safeDeducteePage = Math.min(deducteePage, totalDeducteePages);
  const pagedDeducteeEntries = useMemo(() => {
    const start = (safeDeducteePage - 1) * deducteePageSize;
    return filteredDeducteeEntries.slice(start, start + deducteePageSize);
  }, [filteredDeducteeEntries, safeDeducteePage, deducteePageSize]);

  // Handlers for Challans
  const handleUpdateChallan = (id: string, field: keyof ChallanRow, val: string) => {
    setChallans((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const updated = { ...c, [field]: val };
        if (field === 'section') {
          updated.natureOfPayment = getNatureOfPaymentForSection(val);
        }
        if (field === 'bsr') {
          updated.bsr = val.replace(/\D/g, '').slice(0, 7);
        }
        if (field === 'challanNo') {
          updated.challanNo = val.replace(/\D/g, '').slice(0, 5);
        }
        // Auto-sum total
        if (['tdsAmt', 'surch', 'cess', 'interest', 'fee234e'].includes(field)) {
          const t =
            parseNum(updated.tdsAmt) +
            parseNum(updated.surch) +
            parseNum(updated.cess) +
            parseNum(updated.interest) +
            parseNum(updated.fee234e);
          if (t > 0) updated.total = String(t);
        }
        return updated;
      })
    );
  };

  const handleAddChallan = () => {
    setChallans((prev) => [...prev, createDefaultChallan(defaultSectionCode)]);
  };

  const handleDeleteChallan = (id: string) => {
    if (challans.length <= 1) {
      setChallans([createDefaultChallan(defaultSectionCode)]);
      return;
    }
    setChallans((prev) => prev.filter((c) => c.id !== id));
  };

  // Individual Challan Row Reset
  const handleResetChallanRow = (id: string) => {
    setChallans((prev) =>
      prev.map((c) =>
        c.id === id ? { ...createDefaultChallan(c.section || defaultSectionCode), id } : c
      )
    );
  };

  // Complete Challan Reset All (Independent: clears only current unsaved Challan rows, never deletes saved records)
  const handleResetAllChallans = () => {
    void confirmAction({
      title: 'Reset Unsaved Challan Rows?',
      message: 'Unsaved changes in Challan Details will be cleared.',
      confirmLabel: 'Reset Rows',
      danger: true,
    }).then((ok) => {
      if (ok) setChallans([createDefaultChallan(defaultSectionCode)]);
    });
  };

  // Handlers for Deductees
  const handleUpdateDeductee = (id: string, field: keyof DeducteeRow, val: any) => {
    setDeductees((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = { ...d, [field]: val };
        if (field === 'pan') {
          updated.pan = String(val).toUpperCase().trim();
          if (/^[A-Z]{5}\d{4}[A-Z]$/.test(updated.pan)) {
            updated.panStatus = 'Valid PAN';
          }
        }
        if (field === 'panStatus') {
          if (val === 'PAN Not Available' || val === 'Invalid PAN') {
            updated.rate = '20%';
            updated.deductionType = 'Higher Rate';
          } else {
            updated.rate = calcDeducteeTdsRate(
              updated.section,
              updated.deducteeType,
              'Valid PAN',
              updated.lowerDeductionCert === 'Yes',
              updated.rate
            );
            updated.deductionType = updated.lowerDeductionCert === 'Yes' ? 'Lower Rate' : 'Normal Rate';
          }
        }
        if (field === 'section') {
          updated.natureOfPayment = getNatureOfPaymentForSection(val);
          updated.rate = calcDeducteeTdsRate(
            val,
            updated.deducteeType,
            updated.panStatus,
            updated.lowerDeductionCert === 'Yes'
          );
        }
        if (field === 'deducteeType') {
          updated.rate = calcDeducteeTdsRate(
            updated.section,
            val,
            updated.panStatus,
            updated.lowerDeductionCert === 'Yes'
          );
        }
        if (field === 'lowerDeductionCert') {
          if (val === 'Yes') {
            updated.deductionType = 'Lower Rate';
            if (updated.rate === '20%' || updated.rate === '10%' || updated.rate === '2%') {
              updated.rate = '0.5%';
            }
          } else {
            updated.deductionType = 'Normal Rate';
            updated.rate = calcDeducteeTdsRate(
              updated.section,
              updated.deducteeType,
              updated.panStatus,
              false
            );
          }
        }
        // Auto compute tax if amountPaid or rate changes
        const amt = parseNum(updated.amountPaid);
        const r = parseFloat(String(updated.rate || '0').replace(/%/g, ''));
        if (!isNaN(amt) && !isNaN(r) && amt > 0 && r >= 0) {
          updated.tdsDeducted = String(Math.round((amt * r) / 100));
        }
        return updated;
      })
    );
  };

  const handleAddDeductee = () => {
    setDeductees((prev) => [
      ...prev,
      createDefaultDeductee(defaultSectionCode, challans[0]?.id),
    ]);
  };

  const handleDeleteDeductee = (id: string) => {
    if (deductees.length <= 1) {
      setDeductees([createDefaultDeductee(defaultSectionCode, challans[0]?.id)]);
      return;
    }
    setDeductees((prev) => prev.filter((d) => d.id !== id));
  };

  // Individual Deductee Row Reset
  const handleResetDeducteeRow = (id: string) => {
    setDeductees((prev) =>
      prev.map((d) =>
        d.id === id
          ? { ...createDefaultDeductee(d.section || defaultSectionCode, challans[0]?.id), id }
          : d
      )
    );
  };

  // Complete Deductee Reset All (Independent: clears only current unsaved Deductee rows, never deletes saved records)
  const handleResetAllDeductees = () => {
    void confirmAction({
      title: 'Reset Unsaved Deductee Rows?',
      message: 'Unsaved changes in Deductee Records will be cleared.',
      confirmLabel: 'Reset Rows',
      danger: true,
    }).then((ok) => {
      if (ok) setDeductees([createDefaultDeductee(defaultSectionCode, challans[0]?.id)]);
    });
  };

  // Save handler for full return
  const handleSave = () => {
    if (!activeClientCode) {
      notify('Please select a deductor / client first.', 'warning');
      return;
    }

    const updatedRecord: FilingRecord = {
      id: recordId,
      code: activeClientCode,
      fy: selectedFy,
      q: selectedQuarter,
      form: selectedForm,
      due: due,
      dueCustom: dueCustom,
      status: status,
      prep: prep,
      filed: filed,
      ack: ack.trim(),
      remarks: remarks.trim(),
      notes: notes.trim(),
      x: {
        ...(existingRecord?.x || {}),
        stmt: stmtType,
        token: token.trim(),
        cnt: String(deductees.filter((d) => d.pan || d.amountPaid).length || deductees.length),
        amt: totalDeducteeTax > 0 ? String(totalDeducteeTax) : String(totalChallanTds),
        dep: totalChallanDeposited > 0 ? String(totalChallanDeposited) : '',
        fee: totalChallanFee > 0 ? String(totalChallanFee) : '',
        secCode: activeSecCode,
        secRate: activeSecRate,
        dedDate: deductionDate,
        depDate: challanDepositDate,
        challanDelay: challanPenalty.isDelayed ? String(challanPenalty.monthsOfDelay) : '0',
        challanInt: challanPenalty.isDelayed ? String(challanPenalty.interestDue) : '0',
        filingDelay: returnLateFee.isLate ? String(returnLateFee.daysLate) : '0',
        lateFee234e: returnLateFee.isLate ? String(returnLateFee.fee234e) : '0',
      },
      challans: challans.filter((c) => c.bsr || c.challanNo || c.tdsAmt || c.total),
      deductees: deductees.filter((d) => d.pan || d.name || d.amountPaid || d.tdsDeducted),
    };

    onSaveRecord(updatedRecord);
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2500);
  };

  // Independent Save for Challan Details
  const handleSaveChallansOnly = () => {
    if (!allChallansCompliant) {
      const allErrors = challanValidations.flatMap((v) => v.errors);
      notify(`Correct Challan errors before saving: ${allErrors.slice(0, 3).join('; ')}`, 'error');
      return;
    }
    handleSave();
    setChallanSaveFeedback('Challan Details validated & saved successfully!');
    setTimeout(() => setChallanSaveFeedback(''), 4000);
  };

  // Independent Save for Deductee Records
  const handleSaveDeducteesOnly = () => {
    if (!allDeducteesCompliant) {
      const allErrors = deducteeValidations.flatMap((v) => v.errors);
      notify(`Correct Deductee errors before saving: ${allErrors.slice(0, 3).join('; ')}`, 'error');
      return;
    }
    handleSave();
    setDeducteeSaveFeedback('Deductee Records validated & saved successfully!');
    setTimeout(() => setDeducteeSaveFeedback(''), 4000);
  };

  return (
    <div className="space-y-5 animate-in fade-in duration-150">
      {/* Real-time Date Timeline Error / Warning Banner */}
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

      {/* Top Header & Context Selection Bar for Manual Typing Spaces */}
      <div className="bg-white rounded-xl border-2 border-[#0f2145]/20 p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            {onCloseWorkspace && (
              <button
                onClick={onCloseWorkspace}
                className="p-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 hover:text-[#0f2145] dark:text-[#f5d061] transition cursor-pointer"
                title="Return to Quarterly Register"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-[#0f2145] text-white">
                  Manual Typing Spaces
                </span>
                <span className="text-xs font-bold text-slate-700">
                  Return Data Entry &amp; Working Sheet
                </span>
              </div>
              <h2 className="text-base sm:text-lg font-black text-[#0f2145] dark:text-[#f5d061] mt-0.5">
                {currentDeductor ? currentDeductor.name || currentDeductor.code : 'Select Client'}{' '}
                · {formDef.f} ({formDef.d}) · {currentQInfo.name}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onPrintReturn && existingRecord && (
              <button
                onClick={() => onPrintReturn(existingRecord)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:border-[#0f2145] hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 hover:text-[#0f2145] dark:text-[#f5d061] text-xs font-semibold transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Return Sheet</span>
              </button>
            )}

            <button
              onClick={handleSave}
              className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer ${
                savedSuccess
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#0f2145] hover:bg-[#162d59] text-white'
              }`}
            >
              {savedSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{savedSuccess ? 'Changes Saved!' : 'Save Return Changes'}</span>
            </button>
          </div>
        </div>

        {/* Centralised Statutory Regime Banner */}
        <div className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${governingAct.badgeColor}`}>
          <div className="flex items-center gap-2.5">
            <Scale className="w-5 h-5 shrink-0 text-[#0f2145] dark:text-[#f5d061]" />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-extrabold text-xs sm:text-sm">
                  {governingAct.actName}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/80 border border-current">
                  {governingAct.yearLabel}
                </span>
                <span className="text-[10px] font-semibold text-slate-600">
                  {governingAct.effectiveDate}
                </span>
              </div>
              <p className="text-[11px] text-slate-700 mt-0.5">
                {governingAct.description} Anti-mixing validation active across all rows.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConvertAllSectionsToActiveRegime}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs shadow-xs transition cursor-pointer"
            title={`Ensure all return rows use ${governingAct.actShort} statutory section codes`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Auto-Map All Return Rows to {governingAct.actShort} Codes</span>
          </button>
        </div>

        {/* Browser native datalist for fast typing with statutory suggestions */}
        <datalist id="statutory-sections-datalist">
          {availableSections.map((s) => (
            <option key={s.code} value={s.code}>
              {s.code} – {s.name} ({s.defaultRate})
            </option>
          ))}
        </datalist>

        {/* 1. Client, Section & Period Selector Spaces */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Client Selection Space with Real-time TAN Validation */}
          <div className="flex flex-col gap-1">
            <label className="font-bold text-slate-700 flex items-center justify-between">
              <span className="flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" /> Client / Deductor *
              </span>
              {currentDeductor?.tan && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.2 rounded ${
                    tanValidation.isValid
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-rose-100 text-rose-800'
                  }`}
                  title={tanValidation.message}
                >
                  {tanValidation.isValid ? (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                      <span>Valid TAN</span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="w-3 h-3 text-rose-600" />
                      <span>Invalid TAN</span>
                    </>
                  )}
                </span>
              )}
            </label>
            <select
              value={activeClientCode}
              onChange={(e) => onChangeClient(e.target.value)}
              className="bg-amber-50/70 border border-amber-300 font-bold text-slate-900 rounded p-2 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
            >
              {deductors.map((d) => (
                <option key={d.code} value={d.code}>
                  {dLabel(d)}
                </option>
              ))}
            </select>
            {currentDeductor && (
              <div className="text-[11px] text-slate-500 font-mono flex items-center gap-2">
                <span>TAN: {currentDeductor.tan || '—'}</span>
                <span>PAN: {currentDeductor.pan || '—'}</span>
              </div>
            )}
          </div>

          {/* Section / Form Selection Space */}
          <div className="flex flex-col gap-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <FileText className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" /> Section / Form *
            </label>
            <select
              value={selectedForm}
              onChange={(e) => onChangeForm(e.target.value)}
              className="bg-amber-50/70 border border-amber-300 font-bold text-slate-900 rounded p-2 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
            >
              {FORMS.map((f) => (
                <option key={f.f} value={f.f}>
                  Form {f.f} – {f.d}
                </option>
              ))}
            </select>
            <span className="text-[11px] text-slate-500">
              {formDef.tcs ? 'Rule 31AA TCS Return' : 'Rule 31A TDS Return'} ({governingAct.actShort})
            </span>
          </div>

          {/* Period / Quarter Selection Space */}
          <div className="flex flex-col gap-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" /> Tax Period / Quarter *
            </label>
            <div className="grid grid-cols-4 gap-1">
              {QK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => onChangeQuarter(q)}
                  className={`py-1.5 px-2 text-center rounded font-bold text-xs transition cursor-pointer ${
                    selectedQuarter === q
                      ? 'bg-[#0f2145] text-white shadow-xs'
                      : 'bg-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 border border-slate-200'
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-slate-500">
              {currentQInfo.span} ({is2025 ? `TY ${selectedFy}` : `FY ${selectedFy}`})
            </span>
          </div>

          {/* Filing Status Selection Space */}
          <div className="flex flex-col gap-1">
            <label className="font-bold text-slate-700 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" /> Filing Status *
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as any)}
              className="bg-amber-50/70 border border-amber-300 font-bold text-slate-900 rounded p-2 focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
            >
              {STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
            <div className="text-[11px] text-slate-500 flex items-center justify-between">
              <span>Statutory Due:</span>
              <strong className="text-rose-900 font-mono">{fmtD(due || statutoryDue)}</strong>
            </div>
          </div>
        </div>

        {/* 1B. Statutory Section Code & Prescribed Rates Space */}
        <div className="bg-slate-50 dark:bg-slate-900/60 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-2.5">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-700 pb-1.5">
            <div className="flex items-center gap-1.5 font-bold text-[#0f2145] dark:text-[#f5d061] uppercase tracking-wider text-xs">
              <Percent className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
              <span>Statutory Section Code &amp; Prescribed Rates ({governingAct.actShort})</span>
            </div>
            <span className="text-[11px] font-semibold text-slate-600">
              {governingAct.chapter} · {is2025 ? 'Income-tax Act, 2025' : 'Income-tax Act, 1961'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="sm:col-span-2 flex flex-col gap-1">
              <span className="font-semibold text-slate-800">
                Select Section Code ({is2025 ? 'e.g. 394C, 394J, 394I, 392, 406C' : 'e.g. 194C, 194J, 194I, 192, 206C'}) *
              </span>
              <select
                value={activeSecCode}
                onChange={(e) => {
                  const sc = e.target.value;
                  setActiveSecCode(sc);
                  const sec = availableSections.find((s) => s.code === sc);
                  if (sec) setActiveSecRate(sec.defaultRate);
                }}
                className="bg-white border border-slate-300 rounded p-1.5 text-slate-900 font-bold focus:ring-1 focus:ring-[#d4af37] focus:outline-none cursor-pointer"
              >
                {availableSections.map((s) => (
                  <option key={s.code} value={s.code}>
                    Section {s.code} – {s.name} ({s.defaultRate})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-800">Applicable Section Rate (%)</span>
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={activeSecRate}
                  onChange={(e) => setActiveSecRate(e.target.value)}
                  placeholder="e.g. 2% or 10%"
                  className="w-full bg-white border border-slate-300 rounded p-1.5 text-slate-900 font-bold text-xs focus:ring-1 focus:ring-[#d4af37] focus:outline-none"
                />
                {activeSectionDef?.rates && activeSectionDef.rates.length > 1 && (
                  <select
                    onChange={(e) => {
                      if (e.target.value) setActiveSecRate(e.target.value);
                    }}
                    defaultValue=""
                    className="bg-white border border-slate-300 rounded p-1.5 text-slate-700 text-xs cursor-pointer"
                    title="Select standard rate"
                  >
                    <option value="" disabled>Rates</option>
                    {activeSectionDef.rates.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                )}
              </div>
            </label>
          </div>

          {activeSectionDef && (
            <div className="bg-white/95 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-extrabold text-[#0f2145] dark:text-[#f5d061]">Section {activeSectionDef.code}:</span>{' '}
                  <span className="font-medium">{activeSectionDef.description}</span>
                </div>
                <div className="shrink-0 font-bold text-[11px] bg-rose-100 text-rose-950 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                  Threshold: {activeSectionDef.threshold}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200 dark:border-slate-800 text-[11px] text-slate-600">
                <span className="font-bold text-slate-800">Statutory Provision Mapping:</span>
                <span className="bg-slate-100 px-2 py-0.5 rounded font-mono text-slate-900 font-bold border border-slate-200">
                  {governingAct.actShort} Sec {activeSectionDef.code} ➔ {activeSectionDef.correspondingActName} Sec {activeSectionDef.correspondingCode}
                </span>
                <span className="text-slate-300">·</span>
                <span>CBDT Ref: <strong>{activeSectionDef.cbdtNotification}</strong></span>
                <span className="text-slate-300">·</span>
                <span>{activeSectionDef.chapter}</span>
              </div>
            </div>
          )}
        </div>

        {/* 1C. Delayed Challan Payment & Late Penalty u/s 201(1A) Highlight */}
        <div className="bg-amber-50/50 p-3.5 rounded-xl border border-amber-200 space-y-2.5">
          <div className="flex items-center justify-between border-b border-amber-200 pb-1.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-950 uppercase tracking-wider text-xs">
              <Clock className="w-3.5 h-3.5 text-amber-700" />
              <span>Challan Payment Delay &amp; Penalty Calculator (u/s 201(1A))</span>
            </div>
            <span className="text-[11px] text-amber-900 font-semibold">
              Rule 30: Due 7th of Succeeding Month
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-800">Tax Deduction / Credit Date</span>
              <input
                type="date"
                value={deductionDate}
                onChange={(e) => setDeductionDate(e.target.value)}
                className="bg-white border border-slate-300 rounded p-1.5 text-slate-900 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-semibold text-slate-800">Actual Challan Deposit Date</span>
              <input
                type="date"
                value={challanDepositDate}
                onChange={(e) => setChallanDepositDate(e.target.value)}
                className="bg-white border border-slate-300 rounded p-1.5 text-slate-900 text-xs focus:ring-1 focus:ring-amber-500 focus:outline-none"
              />
            </label>

            <div className="flex flex-col justify-center">
              <span className="text-[10px] text-slate-500 uppercase font-bold">Challan Statutory Due</span>
              <span className="text-xs font-bold text-slate-800 font-mono">
                {challanPenalty.statutoryDueDate ? fmtD(challanPenalty.statutoryDueDate) : '—'}
              </span>
              <span className="text-[10px] text-slate-500">7th of following month (30 Apr for Mar)</span>
            </div>
          </div>

          {challanPenalty.isDelayed ? (
            <div className="p-3 bg-amber-100/90 border border-amber-300 rounded-lg flex flex-wrap items-center justify-between gap-2.5 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                <div>
                  <span className="font-bold">
                    Delayed Challan Deposit: {challanPenalty.monthsOfDelay} Month(s) Delay
                  </span>
                  <p className="text-[11px] text-amber-900 mt-0.5">
                    Statutory interest u/s 201(1A)(ii) @ <strong>1.5% per month</strong> ={' '}
                    <strong className="text-rose-900 font-mono">
                      {money(challanPenalty.interestDue)}
                    </strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleApplyChallanInterest}
                className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] transition shadow-xs cursor-pointer inline-flex items-center gap-1"
              >
                <span>Add ₹{challanPenalty.interestDue} Interest to Challan</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          ) : deductionDate ? (
            <div className="p-2 bg-emerald-50 border border-emerald-200 rounded-lg flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>
                <strong>Challan Paid on Time:</strong> Zero delay interest u/s 201(1A).
              </span>
            </div>
          ) : null}
        </div>

        {/* 1D. Late Return Filing Fee u/s 234E & Penalty u/s 271H Highlight */}
        {returnLateFee.isLate && (
          <div className="p-3 bg-slate-100 dark:bg-slate-800 border border-rose-300 rounded-xl flex flex-wrap items-center justify-between gap-2.5 text-xs text-rose-950">
            <div className="flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-rose-900">
                  Late Return Filing Alert: Delayed by {returnLateFee.daysLate} Day(s)
                </span>
                <p className="text-xs text-rose-950 mt-0.5">
                  Mandatory Late Fee under Section 234E @ <strong>₹200 per day</strong> ={' '}
                  <strong className="text-rose-900 font-mono font-black text-sm">
                    {money(returnLateFee.fee234e)}
                  </strong>
                  {returnLateFee.isCapped && (
                    <span className="ml-1 text-[11px] text-rose-800 font-semibold">(Capped at TDS amt)</span>
                  )}
                </p>
                {returnLateFee.penalty271hApplicable && (
                  <p className="text-[10.5px] font-bold text-rose-800 mt-0.5">
                    ⚠️ Delay exceeds 1 year: Liable to Penalty u/s 271H (₹10,000 to ₹1,00,000)!
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleApplyLateFee}
              className="px-3 py-1 rounded bg-rose-700 hover:bg-rose-800 text-white font-bold text-xs transition shadow-xs cursor-pointer inline-flex items-center gap-1"
            >
              <span>Apply ₹{returnLateFee.fee234e} Late Fee</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* 2. Verification Dates & Receipt Manual Typing Spaces */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-col gap-1">
            <label className="font-semibold text-slate-600">Statement Type</label>
            <select
              value={stmtType}
              onChange={(e) => setStmtType(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded p-1.5 text-slate-800 font-medium cursor-pointer"
            >
              <option value="Regular">Regular Return</option>
              <option value="Correction">Correction Statement</option>
              <option value="Revised">Revised Statement</option>
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-semibold text-slate-600">Prepared On</label>
            <input
              type="date"
              value={prep}
              onChange={(e) => setPrep(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded p-1.5 text-slate-800"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-semibold text-slate-600">Filed On</label>
            <input
              type="date"
              value={filed}
              onChange={(e) => setFiled(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded p-1.5 text-slate-800 font-medium"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-semibold text-slate-600 flex items-center justify-between">
              <span>Ack / Receipt No (15 Digits)</span>
              {ack && ack.length !== 15 && (
                <span className="text-[10px] text-amber-700">15 digits</span>
              )}
            </label>
            <input
              type="text"
              value={ack}
              onChange={(e) => setAck(e.target.value)}
              placeholder="e.g. 012345678901234"
              className="bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-slate-900 font-bold"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label className="font-semibold text-slate-600">Token / RRR Provisional No</label>
            <input
              type="text"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="e.g. RRR1234567"
              className="bg-slate-50 border border-slate-300 rounded p-1.5 font-mono text-slate-800"
            />
          </div>
        </div>
      </div>

      {/* =========================================================================
          1. CHALLAN DETAILS & COMPLIANCE CONTROL PANEL
         ========================================================================= */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
        {/* Challan Top Header & Control Bar */}
        <div className="bg-[#0f2145] text-white p-3 px-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Receipt className="w-4 h-4 text-[#d4af37]" />
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider">
              1. Challan Details · Standardised Dropdowns &amp; Allocation
            </h3>
            <span className="text-[11px] bg-white/20 text-white px-2 py-0.5 rounded-full font-medium">
              {challans.length} Challan(s)
            </span>

            {/* Compliance Status Indicator */}
            {allChallansCompliant ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                <CheckCircle className="w-3 h-3 text-emerald-300" />
                All Challans Validated
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/30 text-slate-300 border border-rose-400/40">
                <AlertCircle className="w-3 h-3 text-[#f5d061]" />
                {challanErrorsCount} Validation Issue(s)
              </span>
            )}

            {challanSaveFeedback && (
              <span className="text-xs font-bold text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/40 animate-pulse">
                ✓ {challanSaveFeedback}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Auto-map to active regime */}
            <button
              type="button"
              onClick={handleConvertAllSectionsToActiveRegime}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition cursor-pointer"
              title={`Map all Challans to ${governingAct.actShort} statutory codes`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Map All to {governingAct.actShort}</span>
            </button>

            {/* Reset All Challans Button (Independent!) */}
            <button
              type="button"
              onClick={handleResetAllChallans}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-400/30 text-slate-300 font-semibold text-xs transition cursor-pointer"
              title="Reset all Challan Details to empty default row without deleting saved database records"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All Challans</span>
            </button>

            {/* Add Challan Button */}
            <button
              type="button"
              onClick={handleAddChallan}
              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#d4af37] hover:bg-[#e6b219] text-slate-950 font-bold text-xs transition cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add Challan</span>
            </button>

            {/* Independent Save Challans Only */}
            <button
              type="button"
              onClick={handleSaveChallansOnly}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition shadow-xs cursor-pointer ${
                allChallansCompliant
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
              title="Validate and save Challan Details independently"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Save Challan Details</span>
            </button>
          </div>
        </div>

        {/* Challan Error & Warning Summary Bar */}
        {(challanErrorsCount > 0 || challanWarningsCount > 0) && (
          <div className="bg-rose-50 border-b border-rose-200 p-2.5 px-4 text-xs text-rose-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <div>
                <span className="font-bold">Challan Validation Warnings: </span>
                {challanValidations
                  .flatMap((v, i) => v.errors.concat(v.warnings).map((msg) => `Row ${i + 1}: ${msg}`))
                  .slice(0, 3)
                  .join(' • ')}
                {challanErrorsCount + challanWarningsCount > 3 && (
                  <span className="ml-1 font-semibold text-rose-700">
                    (+{challanErrorsCount + challanWarningsCount - 3} more)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Challan Details Table with Standardised Searchable Dropdowns */}
        <div className="max-w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-700 font-bold">
              <tr>
                <th className="py-2 px-1 text-center w-7">#</th>
                <th className="py-2 px-1.5 min-w-[130px]">Bank Name *</th>
                <th className="py-2 px-1.5 min-w-[95px]">BSR Code *</th>
                <th className="py-2 px-1.5 min-w-[115px]">Deposit Date *</th>
                <th className="py-2 px-1.5 min-w-[90px]">Challan No *</th>
                <th className="py-2 px-1.5 min-w-[140px]">Major Head *</th>
                <th className="py-2 px-1.5 min-w-[150px]">Minor Head *</th>
                <th className="py-2 px-1.5 min-w-[130px]">Section ({governingAct.actShort}) *</th>
                <th className="py-2 px-1.5 min-w-[100px]">Payment Type</th>
                <th className="py-2 px-1.5 min-w-[90px]">Status *</th>
                <th className="py-2 px-1.5 min-w-[95px] text-right">TDS Amt (₹) *</th>
                <th className="py-2 px-1.5 min-w-[80px] text-right">Surch (₹)</th>
                <th className="py-2 px-1.5 min-w-[80px] text-right">Cess (₹)</th>
                <th className="py-2 px-1.5 min-w-[80px] text-right">Interest (₹)</th>
                <th className="py-2 px-1.5 min-w-[85px] text-right">Fee 234E (₹)</th>
                <th className="py-2 px-1.5 min-w-[110px] text-right">Total (₹) *</th>
                <th className="py-2 px-1.5 min-w-[125px] text-center">Allocated / Balance</th>
                <th className="py-2 px-1 text-center w-16">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {challans.map((c, idx) => {
                const cVal = challanValidations[idx] || {
                  isCompliant: true,
                  errors: [],
                  warnings: [],
                  allocated: 0,
                  balance: 0,
                  fieldErrors: {},
                };
                const cAllocated = calcSingleChallanAllocated(c.id, c.challanNo, deductees);
                const cTotal = parseNum(c.total);
                const cBalance = cTotal - cAllocated;

                return (
                  <tr key={c.id} className="hover:bg-amber-50/20 transition">
                    <td className="py-1.5 px-1 text-center font-bold text-slate-500">
                      {idx + 1}
                    </td>

                    {/* 1. Bank Name Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.bankName || 'State Bank of India'}
                        onChange={(e) => handleUpdateChallan(c.id, 'bankName', e.target.value)}
                        className={`w-full bg-white border rounded px-1.5 py-1 text-xs font-medium cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          cVal.fieldErrors['bankName'] ? 'border-amber-500 bg-amber-50/50' : 'border-slate-300'
                        }`}
                        title={cVal.fieldErrors['bankName'] || 'Select authorized collecting bank'}
                      >
                        {BANK_NAMES.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 2. BSR Code (7 Digits) */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        maxLength={7}
                        value={c.bsr}
                        onChange={(e) => handleUpdateChallan(c.id, 'bsr', e.target.value)}
                        placeholder="7 Digits"
                        className={`w-full bg-white border rounded px-1.5 py-1 font-mono text-slate-900 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          cVal.fieldErrors['bsr'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60 ring-1 ring-rose-300' : 'border-slate-300'
                        }`}
                        title={cVal.fieldErrors['bsr'] || '7-digit BSR code of branch'}
                      />
                    </td>

                    {/* 3. Deposit Date */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="date"
                        value={c.date}
                        onChange={(e) => handleUpdateChallan(c.id, 'date', e.target.value)}
                        className={`w-full bg-white border rounded px-1.5 py-1 text-slate-800 text-xs focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          cVal.fieldErrors['date'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60' : 'border-slate-300'
                        }`}
                        title={cVal.fieldErrors['date'] || 'Challan deposit date'}
                      />
                    </td>

                    {/* 4. Challan Serial No (5 Digits) */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        maxLength={5}
                        value={c.challanNo}
                        onChange={(e) => handleUpdateChallan(c.id, 'challanNo', e.target.value)}
                        placeholder="5 Digits"
                        className={`w-full bg-white border rounded px-1.5 py-1 font-mono text-slate-900 text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          cVal.fieldErrors['challanNo'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60 ring-1 ring-rose-300' : 'border-slate-300'
                        }`}
                        title={cVal.fieldErrors['challanNo'] || 'Challan serial number (CIN)'}
                      />
                    </td>

                    {/* 5. Major Head Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.majorHead || '0020'}
                        onChange={(e) => handleUpdateChallan(c.id, 'majorHead', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {MAJOR_HEADS.map((mh) => (
                          <option key={mh.code} value={mh.code}>
                            {mh.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 6. Minor Head Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.minorHead || '200'}
                        onChange={(e) => handleUpdateChallan(c.id, 'minorHead', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {MINOR_HEADS.map((mh) => (
                          <option key={mh.code} value={mh.code}>
                            {mh.label}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 7. Section Code Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.section}
                        onChange={(e) => handleUpdateChallan(c.id, 'section', e.target.value)}
                        className={`w-full bg-white border rounded px-1.5 py-1 text-xs font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          cVal.fieldErrors['section'] ? 'border-amber-400 bg-amber-50/70 text-amber-950' : 'border-slate-300 text-slate-900'
                        }`}
                        title={cVal.fieldErrors['section'] || `Statutory Section (${c.natureOfPayment || ''})`}
                      >
                        {availableSections.map((s) => (
                          <option key={s.code} value={s.code}>
                            Sec {s.code} – {s.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 8. Payment Type Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.paymentType || 'Regular'}
                        onChange={(e) => handleUpdateChallan(c.id, 'paymentType', e.target.value as any)}
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {CHALLAN_PAYMENT_TYPES.map((pt) => (
                          <option key={pt} value={pt}>
                            {pt}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 9. Status Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={c.status || 'Paid'}
                        onChange={(e) => handleUpdateChallan(c.id, 'status', e.target.value as any)}
                        className={`w-full border rounded px-1.5 py-1 text-xs font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          c.status === 'Paid'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                            : c.status === 'Verified'
                            ? 'bg-blue-50 text-blue-800 border-blue-300'
                            : c.status === 'Failed'
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        }`}
                      >
                        {CHALLAN_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 10. TDS Amount */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.tdsAmt}
                        onChange={(e) => handleUpdateChallan(c.id, 'tdsAmt', e.target.value)}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 focus:border-[#0f2145] rounded px-1.5 py-1 text-right font-mono text-slate-900 text-xs font-semibold focus:outline-none"
                      />
                    </td>

                    {/* 11. Surcharge */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.surch || ''}
                        onChange={(e) => handleUpdateChallan(c.id, 'surch', e.target.value)}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-right font-mono text-slate-700 text-xs focus:outline-none"
                      />
                    </td>

                    {/* 12. Cess */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.cess || ''}
                        onChange={(e) => handleUpdateChallan(c.id, 'cess', e.target.value)}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-right font-mono text-slate-700 text-xs focus:outline-none"
                      />
                    </td>

                    {/* 13. Interest */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.interest || ''}
                        onChange={(e) => handleUpdateChallan(c.id, 'interest', e.target.value)}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-right font-mono text-slate-700 text-xs focus:outline-none"
                      />
                    </td>

                    {/* 14. Fee 234E */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.fee234e || ''}
                        onChange={(e) => handleUpdateChallan(c.id, 'fee234e', e.target.value)}
                        placeholder="0"
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-right font-mono text-slate-700 text-xs focus:outline-none"
                      />
                    </td>

                    {/* 15. Total Deposit */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={c.total}
                        onChange={(e) => handleUpdateChallan(c.id, 'total', e.target.value)}
                        placeholder="Total"
                        className={`w-full border rounded px-1.5 py-1 text-right font-mono text-slate-900 text-xs font-bold focus:outline-none ${
                          cVal.fieldErrors['total'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60' : 'border-amber-300 bg-amber-50/60'
                        }`}
                        title={cVal.fieldErrors['total'] || 'Challan deposit total'}
                      />
                    </td>

                    {/* 16. Live Allocation & Balance Tracking */}
                    <td className="py-1.5 px-1.5 text-center">
                      <div className="flex flex-col gap-0.5 text-[10px]">
                        <span className="font-mono text-slate-600">
                          Alloc: <strong>{money(cAllocated)}</strong>
                        </span>
                        <span
                          className={`font-mono font-bold px-1.5 py-0.5 rounded ${
                            cBalance < 0
                              ? 'bg-rose-100 text-rose-800 border border-rose-300'
                              : cBalance === 0 && cTotal > 0
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-blue-50 text-blue-800 border border-blue-200'
                          }`}
                          title={
                            cBalance < 0
                              ? 'Available Challan balance is insufficient (Over-allocated!)'
                              : 'Available balance for deductee allocation'
                          }
                        >
                          {cBalance < 0 ? `Deficit: ${money(cBalance)}` : `Bal: ${money(cBalance)}`}
                        </span>
                      </div>
                    </td>

                    {/* 17. Row Actions: Reset Row & Delete Row */}
                    <td className="py-1.5 px-1 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleResetChallanRow(c.id)}
                          className="p-1 text-slate-400 hover:text-amber-700 transition cursor-pointer"
                          title="Reset this Challan row to default values"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteChallan(c.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                          title="Delete this Challan row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {/* Challan Totals Footer */}
            <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold text-xs text-slate-900">
              <tr>
                <td colSpan={10} className="py-2.5 px-3 text-right uppercase tracking-wider">
                  Challans Total:
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono text-[#0f2145] dark:text-[#f5d061]">
                  {money(totalChallanTds)}
                </td>
                <td colSpan={3}></td>
                <td className="py-2.5 px-1.5 text-right font-mono text-slate-700">
                  {totalChallanFee > 0 ? money(totalChallanFee) : '—'}
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061]">
                  {money(totalChallanDeposited)}
                </td>
                <td className="py-2.5 px-1 text-center font-mono text-[10.5px]">
                  Total Alloc: {money(totalDeducteeTax)}
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* =========================================================================
          INTER-MODULE RECONCILIATION SUMMARY BAR (Challans vs Deductees)
         ========================================================================= */}
      <div className="bg-gradient-to-r from-slate-50 via-amber-50/40 to-slate-50 rounded-xl border border-slate-300 p-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 sm:gap-6 text-xs">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                Statutory Reconciliation:
              </span>
            </div>

            <div>
              <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                Total Challans Deposited
              </span>
              <span className="text-sm font-black text-[#0f2145] dark:text-[#f5d061] font-mono">
                {money(totalChallanDeposited)}
              </span>
            </div>

            <div className="text-slate-300 font-light text-xl">−</div>

            <div>
              <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                Total TDS Allocated (Deductees)
              </span>
              <span className="text-sm font-black text-slate-900 font-mono">
                {money(totalDeducteeTax)}
              </span>
            </div>

            <div className="text-slate-300 font-light text-xl">=</div>

            <div>
              <span className="text-[10px] text-slate-500 uppercase font-semibold block">
                Unallocated Challan Credit
              </span>
              <span
                className={`text-sm font-black font-mono ${
                  balanceDiff === 0 && totalDeducteeTax > 0
                    ? 'text-emerald-700'
                    : balanceDiff < 0
                    ? 'text-rose-600'
                    : 'text-blue-700'
                }`}
              >
                {money(balanceDiff)}
              </span>
            </div>
          </div>

          <div>
            {balanceDiff === 0 && totalDeducteeTax > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300 shadow-2xs">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                ✓ Balanced &amp; Fully Reconciled
              </span>
            ) : balanceDiff < 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800 border border-rose-300 shadow-2xs">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                ⚠️ Over-Allocated by {money(Math.abs(balanceDiff))} (Challan Insufficient)
              </span>
            ) : totalDeducteeTax > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-900 border border-blue-300 shadow-2xs">
                <Coins className="w-3.5 h-3.5 text-blue-600" />
                {money(balanceDiff)} Available for Allocation
              </span>
            ) : (
              <span className="text-xs text-slate-500 font-medium">
                Add challans and deductees to verify balance
              </span>
            )}
          </div>
        </div>
      </div>

      {/* =========================================================================
          2. DEDUCTEE RECORDS & BREAKDOWN COMPLIANCE CONTROL PANEL
         ========================================================================= */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs space-y-0">
        {/* Deductee Top Header & Control Bar */}
        <div className="bg-[#0f2145] text-white p-3 px-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Users className="w-4 h-4 text-[#d4af37]" />
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider">
              2. Deductee Records &amp; Breakdown · Dropdown Fields &amp; Challan Mapping
            </h3>
            <span className="text-[11px] bg-white/20 text-white px-2 py-0.5 rounded-full font-medium">
              {deductees.length} Deductee(s)
            </span>

            {/* Compliance Status Indicator */}
            {allDeducteesCompliant ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                <CheckCircle className="w-3 h-3 text-emerald-300" />
                All Deductees Validated
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-500/30 text-slate-300 border border-rose-400/40">
                <AlertCircle className="w-3 h-3 text-[#f5d061]" />
                {deducteeErrorsCount} Validation Issue(s)
              </span>
            )}

            {deducteeSaveFeedback && (
              <span className="text-xs font-bold text-emerald-300 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/40 animate-pulse">
                ✓ {deducteeSaveFeedback}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Auto-map to active regime */}
            <button
              type="button"
              onClick={handleConvertAllSectionsToActiveRegime}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-semibold text-xs transition cursor-pointer"
              title={`Map all Deductees to ${governingAct.actShort} statutory codes`}
            >
              <RefreshCw className="w-3 h-3" />
              <span>Map All to {governingAct.actShort}</span>
            </button>

            {/* Reset All Deductees Button (Independent!) */}
            <button
              type="button"
              onClick={handleResetAllDeductees}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-400/30 text-slate-300 font-semibold text-xs transition cursor-pointer"
              title="Reset all Deductee Records to empty default row without deleting saved database records"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset All Deductees</span>
            </button>

            {/* Add Deductee Button */}
            <button
              type="button"
              onClick={handleAddDeductee}
              className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#d4af37] hover:bg-[#e6b219] text-slate-950 font-bold text-xs transition cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add Deductee</span>
            </button>

            {/* Independent Save Deductees Only */}
            <button
              type="button"
              onClick={handleSaveDeducteesOnly}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold transition shadow-xs cursor-pointer ${
                allDeducteesCompliant
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
              }`}
              title="Validate and save Deductee Records independently"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Save Deductee Records</span>
            </button>
          </div>
        </div>

        {/* Deductee Error & Warning Summary Bar */}
        {(deducteeErrorsCount > 0 || deducteeWarningsCount > 0) && (
          <div className="bg-rose-50 border-b border-rose-200 p-2.5 px-4 text-xs text-rose-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <div>
                <span className="font-bold">Deductee Validation Warnings: </span>
                {deducteeValidations
                  .flatMap((v, i) => v.errors.concat(v.warnings).map((msg) => `Row ${i + 1}: ${msg}`))
                  .slice(0, 3)
                  .join(' • ')}
                {deducteeErrorsCount + deducteeWarningsCount > 3 && (
                  <span className="ml-1 font-semibold text-rose-700">
                    (+{deducteeErrorsCount + deducteeWarningsCount - 3} more)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Search & Pagination Bar when Deductees > 0 */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={deducteeSearch}
              onChange={(e) => {
                setDeducteeSearch(e.target.value);
                setDeducteePage(1);
              }}
              placeholder={`Search ${deductees.length.toLocaleString('en-IN')} deductee rows (Name, PAN, Section)...`}
              className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs w-64"
            />
            <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300">
              Showing {filteredDeducteeEntries.length === 0 ? 0 : (safeDeducteePage - 1) * deducteePageSize + 1}–{Math.min(safeDeducteePage * deducteePageSize, filteredDeducteeEntries.length)} of {filteredDeducteeEntries.length.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[11px]">
            <select
              value={deducteePageSize}
              onChange={(e) => {
                setDeducteePageSize(Number(e.target.value));
                setDeducteePage(1);
              }}
              className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={250}>250 / page</option>
            </select>
            <button type="button" disabled={safeDeducteePage <= 1} onClick={() => setDeducteePage(1)} className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer">First</button>
            <button type="button" disabled={safeDeducteePage <= 1} onClick={() => setDeducteePage((p) => Math.max(1, p - 1))} className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer">Prev</button>
            <span className="px-2 font-bold">Page {safeDeducteePage} / {totalDeducteePages}</span>
            <button type="button" disabled={safeDeducteePage >= totalDeducteePages} onClick={() => setDeducteePage((p) => Math.min(totalDeducteePages, p + 1))} className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer">Next</button>
            <button type="button" disabled={safeDeducteePage >= totalDeducteePages} onClick={() => setDeducteePage(totalDeducteePages)} className="px-2 py-1 rounded border border-slate-300 disabled:opacity-40 cursor-pointer">Last</button>
          </div>
        </div>

        {/* Deductee Records Table with Standardised Searchable Dropdowns */}
        <div className="max-w-full overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-700 text-slate-700 font-bold">
              <tr>
                <th className="py-2 px-1 text-center w-7">#</th>
                <th className="py-2 px-1.5 min-w-[170px]">Deductee / Payee Name *</th>
                <th className="py-2 px-1.5 min-w-[110px]">Deductee Type *</th>
                <th className="py-2 px-1.5 min-w-[95px]">Residential</th>
                <th className="py-2 px-1.5 min-w-[115px]">PAN Status *</th>
                <th className="py-2 px-1.5 min-w-[110px]">PAN (10 Chars) *</th>
                <th className="py-2 px-1.5 min-w-[130px]">Section ({governingAct.actShort}) *</th>
                <th className="py-2 px-1.5 min-w-[115px]">Payment Date *</th>
                <th className="py-2 px-1.5 min-w-[110px] text-right">Amount Paid (₹) *</th>
                <th className="py-2 px-1.5 min-w-[95px] text-center">TDS Rate *</th>
                <th className="py-2 px-1.5 min-w-[110px] text-right">TDS Deducted (₹) *</th>
                <th className="py-2 px-1.5 min-w-[110px]">Deduction Type</th>
                <th className="py-2 px-1.5 min-w-[85px]">Lower Cert?</th>
                <th className="py-2 px-1.5 min-w-[110px]">Timing</th>
                <th className="py-2 px-1.5 min-w-[170px]">Linked Challan *</th>
                <th className="py-2 px-1.5 min-w-[120px]">Remarks</th>
                <th className="py-2 px-1 text-center w-16">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {pagedDeducteeEntries.map(({ d, idx }) => {
                const dVal = deducteeValidations[idx] || {
                  isCompliant: true,
                  errors: [],
                  warnings: [],
                  fieldErrors: {},
                };

                return (
                  <tr key={d.id} className="hover:bg-amber-50/20 transition">
                    <td className="py-1.5 px-1 text-center font-bold text-slate-500">
                      {idx + 1}
                    </td>

                    {/* 1. Deductee Name */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={d.name}
                        onChange={(e) => handleUpdateDeductee(d.id, 'name', e.target.value)}
                        placeholder="Full Legal Name"
                        className={`w-full bg-white border rounded px-1.5 py-1 text-slate-900 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          dVal.fieldErrors['name'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60' : 'border-slate-300'
                        }`}
                        title={dVal.fieldErrors['name'] || 'Full Name of Deductee / Entity'}
                      />
                    </td>

                    {/* 2. Deductee Type Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.deducteeType || 'Individual'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'deducteeType', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {DEDUCTEE_TYPES.map((dt) => (
                          <option key={dt} value={dt}>
                            {dt}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 3. Residential Status Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.residentialStatus || 'Resident'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'residentialStatus', e.target.value as any)}
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {RESIDENTIAL_STATUSES.map((rs) => (
                          <option key={rs} value={rs}>
                            {rs}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 4. PAN Status Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.panStatus || 'Valid PAN'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'panStatus', e.target.value as any)}
                        className={`w-full border rounded px-1 py-1 text-xs font-semibold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          d.panStatus === 'PAN Not Available'
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : d.panStatus === 'Invalid PAN'
                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        }`}
                        title="If PAN is Not Available or Invalid, statutory 20% penal rate applies u/s 206AA"
                      >
                        {PAN_STATUSES.map((ps) => (
                          <option key={ps} value={ps}>
                            {ps}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 5. Deductee PAN (10 chars) */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        maxLength={10}
                        value={d.pan}
                        onChange={(e) => handleUpdateDeductee(d.id, 'pan', e.target.value)}
                        placeholder="ABCDE1234F"
                        disabled={d.panStatus === 'PAN Not Available'}
                        className={`w-full border rounded px-1.5 py-1 font-mono text-xs uppercase font-bold focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          d.panStatus === 'PAN Not Available'
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                            : dVal.fieldErrors['pan']
                            ? 'bg-rose-50 border-rose-400 text-rose-900 ring-1 ring-rose-300'
                            : 'bg-white border-slate-300 text-slate-900'
                        }`}
                        title={dVal.fieldErrors['pan'] || '10-character alphanumeric PAN'}
                      />
                    </td>

                    {/* 6. Section Code Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.section}
                        onChange={(e) => handleUpdateDeductee(d.id, 'section', e.target.value)}
                        className={`w-full bg-white border rounded px-1.5 py-1 text-xs font-bold cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          dVal.fieldErrors['section'] ? 'border-amber-400 bg-amber-50/70 text-amber-950' : 'border-slate-300 text-slate-900'
                        }`}
                        title={dVal.fieldErrors['section'] || `Statutory Section (${d.natureOfPayment || ''})`}
                      >
                        {availableSections.map((s) => (
                          <option key={s.code} value={s.code}>
                            Sec {s.code} – {s.name}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 7. Payment Date */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="date"
                        value={d.paymentDate}
                        onChange={(e) => handleUpdateDeductee(d.id, 'paymentDate', e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-slate-800 text-xs focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      />
                    </td>

                    {/* 8. Amount Paid / Credited */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={d.amountPaid}
                        onChange={(e) => handleUpdateDeductee(d.id, 'amountPaid', e.target.value)}
                        placeholder="0"
                        className={`w-full bg-white border rounded px-1.5 py-1 text-right font-mono text-slate-900 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          dVal.fieldErrors['amountPaid'] ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60 ring-1 ring-rose-300' : 'border-slate-300'
                        }`}
                        title={dVal.fieldErrors['amountPaid'] || 'Gross Amount Paid or Credited'}
                      />
                    </td>

                    {/* 9. TDS Rate (%) Dropdown / Input */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.rate}
                        onChange={(e) => handleUpdateDeductee(d.id, 'rate', e.target.value)}
                        className={`w-full border rounded px-1 py-1 text-center font-mono font-bold text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] ${
                          d.rate === '20%'
                            ? 'bg-rose-50 text-rose-800 border-rose-300'
                            : 'bg-white text-slate-900 border-slate-300'
                        }`}
                        title={d.rate === '20%' ? 'Higher statutory rate applied u/s 206AA' : 'Applicable TDS Rate'}
                      >
                        <option value="0.1%">0.1%</option>
                        <option value="0.5%">0.5% (Lower)</option>
                        <option value="1%">1% (Ind/HUF)</option>
                        <option value="2%">2% (Corporate)</option>
                        <option value="5%">5% (Brokerage)</option>
                        <option value="10%">10% (Prof/Rent)</option>
                        <option value="20%">20% (Sec 206AA)</option>
                        <option value="Nil">0% (Nil Rate)</option>
                        <option value="Average">Average (Salary)</option>
                      </select>
                    </td>

                    {/* 10. TDS Deducted (₹) */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={d.tdsDeducted}
                        onChange={(e) => handleUpdateDeductee(d.id, 'tdsDeducted', e.target.value)}
                        placeholder="0"
                        className={`w-full border rounded px-1.5 py-1 text-right font-mono text-slate-900 text-xs font-bold focus:outline-none ${
                          dVal.fieldErrors['tdsDeducted']
                            ? 'border-rose-400 bg-slate-50 dark:bg-slate-900/60 ring-1 ring-rose-300'
                            : 'border-amber-300 bg-amber-50/60'
                        }`}
                        title={dVal.fieldErrors['tdsDeducted'] || 'Calculated TDS Amount'}
                      />
                    </td>

                    {/* 11. Deduction Type Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.deductionType || 'Normal Rate'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'deductionType', e.target.value as any)}
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {DEDUCTION_TYPES.map((dt) => (
                          <option key={dt} value={dt}>
                            {dt}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 12. Lower Deduction Cert Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.lowerDeductionCert || 'No'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'lowerDeductionCert', e.target.value as any)}
                        className={`w-full border rounded px-1 py-1 text-xs cursor-pointer focus:outline-none ${
                          d.lowerDeductionCert === 'Yes'
                            ? 'bg-blue-50 text-blue-900 border-blue-300 font-bold'
                            : 'bg-white border-slate-300 text-slate-700'
                        }`}
                      >
                        <option value="No">No</option>
                        <option value="Yes">Yes (197)</option>
                      </select>
                    </td>

                    {/* 13. Deduction Timing Dropdown */}
                    <td className="py-1.5 px-1.5">
                      <select
                        value={d.deductionTiming || 'At Payment'}
                        onChange={(e) => handleUpdateDeductee(d.id, 'deductionTiming', e.target.value as any)}
                        className="w-full bg-white border border-slate-300 rounded px-1 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      >
                        {DEDUCTION_TIMINGS.map((tm) => (
                          <option key={tm} value={tm}>
                            {tm}
                          </option>
                        ))}
                      </select>
                    </td>

                    {/* 14. Linked Challan Dropdown (Connected to Challan Details!) */}
                    <td className="py-1.5 px-1.5">
                      <div className="space-y-0.5">
                        <select
                          value={d.challanMapping || ''}
                          onChange={(e) => handleUpdateDeductee(d.id, 'challanMapping', e.target.value)}
                          className={`w-full bg-white border rounded px-1.5 py-1 text-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#0f2145] font-medium ${
                            dVal.fieldErrors['challanMapping']
                              ? 'border-amber-400 bg-amber-50/70 text-amber-950'
                              : 'border-slate-300 text-slate-900'
                          }`}
                          title={dVal.fieldErrors['challanMapping'] || 'Select Challan from Challan Details to map this deduction'}
                        >
                          <option value="">— Link Challan —</option>
                          {challans.map((c, i) => {
                            const bal = challanAvailableMap.get(c.id) ?? parseNum(c.total);
                            const label = `Chn #${c.challanNo || String(i + 1)} · BSR ${c.bsr || 'N/A'} (Avail: ₹${bal.toLocaleString('en-IN')})`;
                            return (
                              <option key={c.id} value={c.id}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                        {dVal.fieldErrors['challanMapping'] && (
                          <span className="text-[9.5px] text-amber-700 font-bold block truncate">
                            {dVal.fieldErrors['challanMapping']}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* 15. Remarks / Certificate No */}
                    <td className="py-1.5 px-1.5">
                      <input
                        type="text"
                        value={d.remarks || ''}
                        onChange={(e) => handleUpdateDeductee(d.id, 'remarks', e.target.value)}
                        placeholder="Remarks / Ref"
                        className="w-full bg-white border border-slate-300 rounded px-1.5 py-1 text-slate-700 text-xs focus:outline-none focus:ring-1 focus:ring-[#0f2145]"
                      />
                    </td>

                    {/* 16. Row Actions: Reset Row & Delete Row */}
                    <td className="py-1.5 px-1 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleResetDeducteeRow(d.id)}
                          className="p-1 text-slate-400 hover:text-amber-700 transition cursor-pointer"
                          title="Reset this Deductee row to default values"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDeductee(d.id)}
                          className="p-1 text-slate-400 hover:text-rose-600 transition cursor-pointer"
                          title="Delete this Deductee row"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {/* Deductee Totals Footer */}
            <tfoot className="bg-slate-50 border-t-2 border-slate-300 font-bold text-xs text-slate-900">
              <tr>
                <td colSpan={8} className="py-2.5 px-3 text-right uppercase tracking-wider">
                  Deductees Total:
                </td>
                <td className="py-2.5 px-1.5 text-right font-mono text-slate-800">
                  {money(totalDeducteePaid)}
                </td>
                <td></td>
                <td className="py-2.5 px-1.5 text-right font-mono text-sm font-extrabold text-[#0f2145] dark:text-[#f5d061]">
                  {money(totalDeducteeTax)}
                </td>
                <td colSpan={6}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 6. Pre-defined Text Templates for Common Filing Notes & Remarks */}
      <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-300 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
          <div className="flex items-center gap-1.5 font-bold text-slate-800 uppercase tracking-wider text-xs">
            <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>Pre-defined Text Templates for Fast Manual Entry</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Click any chip to append text into Remarks or Internal Notes
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILING_NOTE_TEMPLATES.map((tmpl) => (
            <button
              key={tmpl.id}
              type="button"
              onClick={() => handleApplyTemplate(tmpl)}
              className="px-2.5 py-1 rounded-full bg-white hover:bg-slate-50 dark:hover:bg-slate-800/60 border border-slate-300 hover:border-[#0f2145] text-slate-800 hover:text-[#0f2145] dark:text-[#f5d061] font-semibold text-[11px] transition cursor-pointer shadow-2xs flex items-center gap-1 active:scale-95"
              title={`Insert into ${tmpl.target}: "${tmpl.text}"`}
            >
              <span>{tmpl.label}</span>
              <span className="text-[9px] text-slate-400 uppercase font-mono">({tmpl.target})</span>
            </button>
          ))}
        </div>
      </div>

      {/* 7. Remarks & Internal Notes Manual Typing Spaces */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
          <label className="font-bold text-[#0f2145] dark:text-[#f5d061] flex items-center justify-between">
            <span className="uppercase tracking-wider">Statutory Remarks (For Client Reports)</span>
          </label>
          <textarea
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Type return remarks, challan reference, TRACES notices, or client instructions..."
            className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none resize-y"
          />
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-2">
          <label className="font-bold text-slate-800 flex items-center justify-between">
            <span className="uppercase tracking-wider flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-[#0f2145] dark:text-[#f5d061]" />
              Internal Notes &amp; Comments
            </span>
            <span className="text-[10px] text-slate-400 font-normal">(Internal Office Audit)</span>
          </label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Type internal comments, preparer checklist, partner reviews, or audit follow-up..."
            className="w-full bg-slate-50 border border-slate-300 rounded p-2 text-slate-900 focus:ring-1 focus:ring-[#0f2145] focus:outline-none resize-y"
          />
        </div>
      </div>

      {/* Bottom Save Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-white rounded-xl border border-slate-200 shadow-sm">
        <div className="text-xs text-slate-600">
          All entries are stored and automatically synchronized across shared URL sessions.
        </div>

        <div className="flex items-center gap-2">
          {onCloseWorkspace && (
            <button
              type="button"
              onClick={onCloseWorkspace}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold transition cursor-pointer"
            >
              Close &amp; View in Register Table
            </button>
          )}

          <button
            type="button"
            onClick={handleSave}
            className={`inline-flex items-center gap-2 px-6 py-2 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer ${
              savedSuccess
                ? 'bg-emerald-700 text-white'
                : 'bg-[#0f2145] hover:bg-[#162d59] text-white'
            }`}
          >
            {savedSuccess ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            <span>{savedSuccess ? 'Changes Saved Successfully!' : 'Save Return Entries'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
