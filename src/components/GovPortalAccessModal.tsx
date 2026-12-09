import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  PortalCategory,
  PortalCredentialProfile,
  PortalDiagnosticLog,
  SuiteId,
} from '../types';
import {
  applyCredentialAutoFillToForm,
  assertSafeHttpsUrl,
  AutoFillFormOutcome,
  decryptVaultSecret,
  encryptVaultSecret,
  GOV_PORTAL_DIRECTORY,
  GovPortalSpec,
  maskLoginIdentifier,
  PortalLaunchHandoffResult,
  preparePortalLaunchHandoff,
} from '../utils/govPortalDirectory';
import { uid } from '../utils/tds';
import { useUiFeedback } from './UiFeedback';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCopy,
  Edit2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  History,
  KeyRound,
  Lock,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  Unlock,
  Wrench,
  X,
} from 'lucide-react';

interface GovPortalAccessModalProps {
  open: boolean;
  onClose: () => void;
  state: AppState;
  activeSuite: SuiteId;
  actorName: string;
  onMutateState: (updater: (prev: AppState) => AppState, auditSummary?: string) => void;
}

const CATEGORIES: Array<'All' | PortalCategory> = [
  'All',
  'Direct Tax',
  'GST & Indirect Tax',
  'Corporate & MCA',
  'Statutory & Regulatory',
];

function defaultPortalIdForSuite(suite: SuiteId): string {
  if (suite === 'gst') return 'gst_portal';
  if (suite === 'tds' || suite === 'payroll') return 'traces';
  if (suite === 'company_tax' || suite === 'audit') return 'mca21';
  return 'it_efiling';
}

export const GovPortalAccessModal: React.FC<GovPortalAccessModalProps> = ({
  open,
  onClose,
  state,
  activeSuite,
  actorName,
  onMutateState,
}) => {
  const { notify } = useUiFeedback();
  const clients = state.clients || [];
  const defaultClientCode = state.ui?.client || clients[0]?.code || state.deductors?.[0]?.code || '';

  const [selectedClientCode, setSelectedClientCode] = useState<string>(defaultClientCode);
  const [categoryFilter, setCategoryFilter] = useState<'All' | PortalCategory>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPortalId, setSelectedPortalId] = useState<string>(() => defaultPortalIdForSuite(activeSuite));
  const [activeSubTab, setActiveSubTab] = useState<'guide' | 'vault' | 'audit'>('guide');

  // Form state for Add / Modify Client Portal Credential
  const [editingCredentialId, setEditingCredentialId] = useState<string | null>(null);
  const [loginIdInput, setLoginIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [passphraseInput, setPassphraseInput] = useState('');
  const [signatoryInput, setSignatoryInput] = useState('');
  const [authTypeInput, setAuthTypeInput] =
    useState<PortalCredentialProfile['authType']>('Password + OTP');
  const [notesInput, setNotesInput] = useState('');

  // Session Unlock & Revealed Credentials Cache (memory-only, never persisted)
  const [revealPassphrase, setRevealPassphrase] = useState('');
  const [sessionPassphrase, setSessionPassphrase] = useState('');
  const [revealedIds, setRevealedIds] = useState<Record<string, string>>({});
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, string>>({});
  const [showUnlockedPasswordIds, setShowUnlockedPasswordIds] = useState<Record<string, boolean>>({});
  const [lastHandoffNote, setLastHandoffNote] = useState<string>('');
  const [handoffSession, setHandoffSession] = useState<PortalLaunchHandoffResult | null>(null);
  const [preferredCopyOrder, setPreferredCopyOrder] = useState<'password' | 'loginId'>('password');
  const [pendingLaunch, setPendingLaunch] = useState<{
    portal: GovPortalSpec;
    url: string;
    cred: PortalCredentialProfile;
  } | null>(null);
  const [gatePassphrase, setGatePassphrase] = useState('');
  const [showAutoFillPanel, setShowAutoFillPanel] = useState(false);
  const [lastAutoFillOutcome, setLastAutoFillOutcome] = useState<AutoFillFormOutcome | null>(null);
  const [sandboxSubmitNotice, setSandboxSubmitNotice] = useState<string>('');
  const [showSensitiveRegs, setShowSensitiveRegs] = useState(false);

  const unlockedLaunchAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const verifyFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelectedClientCode((prev) => prev || state.ui?.client || clients[0]?.code || state.deductors?.[0]?.code || '');
    } else {
      setPendingLaunch(null);
      setGatePassphrase('');
    }
  }, [open, state.ui?.client, clients, state.deductors]);

  const clientProfile = useMemo(
    () =>
      clients.find((c) => c.code === selectedClientCode) ||
      state.deductors.find((d) => d.code === selectedClientCode) ||
      null,
    [clients, state.deductors, selectedClientCode]
  );

  const filteredPortals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return GOV_PORTAL_DIRECTORY.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.shortName.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.officialUrl.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, searchQuery]);

  const activePortal: GovPortalSpec = useMemo(
    () => GOV_PORTAL_DIRECTORY.find((p) => p.id === selectedPortalId) || GOV_PORTAL_DIRECTORY[0],
    [selectedPortalId]
  );

  const clientCredentials = useMemo(
    () => (state.portalCredentials || []).filter((c) => !selectedClientCode || c.clientCode === selectedClientCode),
    [state.portalCredentials, selectedClientCode]
  );

  const clientCredentialsMap = useMemo(() => {
    const map = new Map<string, PortalCredentialProfile>();
    (state.portalCredentials || [])
      .filter((c) => c.clientCode === selectedClientCode)
      .forEach((c) => map.set(c.portalId, c));
    return map;
  }, [state.portalCredentials, selectedClientCode]);

  const activeCredential = clientCredentialsMap.get(activePortal.id);

  // Pre-decrypt ALL client vault profiles into React memory once sessionPassphrase is unlocked
  // so clicking ANY portal URL link has User ID & Password synchronously ready before tab switch.
  useEffect(() => {
    if (!open || !sessionPassphrase || clientCredentials.length === 0) return;
    const pendingCreds = clientCredentials.filter(
      (c) =>
        (c.encryptedLoginEnvelope && !revealedIds[c.id]) ||
        (c.encryptedPasswordEnvelope && !revealedPasswords[c.id])
    );
    if (pendingCreds.length === 0) return;

    let cancelled = false;
    (async () => {
      const nextIds: Record<string, string> = {};
      const nextPws: Record<string, string> = {};
      for (const cred of pendingCreds) {
        try {
          if (cred.encryptedLoginEnvelope && !revealedIds[cred.id]) {
            nextIds[cred.id] = await decryptVaultSecret(cred.encryptedLoginEnvelope, sessionPassphrase);
          }
          if (cred.encryptedPasswordEnvelope && !revealedPasswords[cred.id]) {
            nextPws[cred.id] = await decryptVaultSecret(cred.encryptedPasswordEnvelope, sessionPassphrase);
          }
        } catch {
          // Different passphrase used for this entry; user can unlock specifically when launching
        }
      }
      if (!cancelled) {
        if (Object.keys(nextIds).length > 0) {
          setRevealedIds((prev) => ({ ...prev, ...nextIds }));
        }
        if (Object.keys(nextPws).length > 0) {
          setRevealedPasswords((prev) => ({ ...prev, ...nextPws }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, sessionPassphrase, clientCredentials, revealedIds, revealedPasswords]);

  const clientAuditLogs = useMemo(
    () =>
      (state.portalLogs || []).filter(
        (l) => !selectedClientCode || !l.clientCode || l.clientCode === selectedClientCode
      ),
    [state.portalLogs, selectedClientCode]
  );

  if (!open) return null;

  const safeOfficialUrl = assertSafeHttpsUrl(activePortal.officialUrl);
  const safeLoginUrl = assertSafeHttpsUrl(activePortal.loginUrl);

  const getRegistrationForPortal = (portal: GovPortalSpec): string => {
    if (!clientProfile) return '';
    const cm = clientProfile as any;
    if (portal.identifierType === 'PAN') return cm.pan || '';
    if (portal.identifierType === 'TAN') return cm.tan || '';
    if (portal.identifierType === 'GSTIN') return cm.gstin || '';
    if (portal.identifierType === 'CIN') return cm.cin || '';
    return cm.pan || cm.tan || cm.gstin || '';
  };

  const resetFormToNew = () => {
    setEditingCredentialId(null);
    setLoginIdInput('');
    setPasswordInput('');
    setSignatoryInput('');
    setAuthTypeInput('Password + OTP');
    setNotesInput('');
  };

  const populateFormForModify = (cred: PortalCredentialProfile) => {
    setSelectedPortalId(cred.portalId);
    setSelectedClientCode(cred.clientCode);
    setEditingCredentialId(cred.id);
    setLoginIdInput(revealedIds[cred.id] || '');
    setPasswordInput(revealedPasswords[cred.id] || '');
    setSignatoryInput(cred.signatoryName || '');
    setAuthTypeInput(cred.authType);
    setNotesInput(cred.notes || '');
    setActiveSubTab('vault');
    notify(
      `Loaded ${cred.portalName} for Editing`,
      'info',
      revealedIds[cred.id]
        ? 'Modify Login ID, Password or details and save.'
        : 'Enter new Login ID/Password (or leave blank after updating notes to preserve existing encrypted keys).'
    );
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} Copied to Clipboard`, 'success');
    } catch {
      notify('Clipboard Copy Blocked by Browser', 'warning', 'Use the reveal field to select and copy manually.');
    }
  };

  const syncBrowserPasswordManager = (portal: GovPortalSpec, loginId?: string, password?: string) => {
    try {
      const win = typeof window !== 'undefined' ? (window as any) : null;
      if (win && typeof win.PasswordCredential === 'function' && navigator.credentials?.store && loginId && password) {
        const credObj = new win.PasswordCredential({
          id: loginId,
          password,
          name: `${portal.shortName}${selectedClientCode ? ` · ${selectedClientCode}` : ''}`,
        });
        void navigator.credentials.store(credObj).catch(() => undefined);
      }
    } catch {
      // Browser Credential Management API unavailable or disallowed
    }
  };

  const finalizePortalHandoff = (params: {
    portal: GovPortalSpec;
    launchedUrl: string;
    handoff: PortalLaunchHandoffResult;
    cred?: PortalCredentialProfile;
  }) => {
    const { portal, launchedUrl, handoff, cred } = params;
    const now = new Date().toISOString();
    setSelectedPortalId(portal.id);
    setHandoffSession(handoff);
    setLastAutoFillOutcome(null);
    setSandboxSubmitNotice('');

    if (handoff.status === 'ready') {
      if (handoff.clipboardValue && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        // Invoke synchronously inside user click gesture before browser switches tab focus
        void navigator.clipboard.writeText(handoff.clipboardValue).catch(() => undefined);
      }
      syncBrowserPasswordManager(portal, handoff.loginId, handoff.password);

      const note =
        handoff.clipboardLabel === 'Password'
          ? `Ready for ${portal.shortName}: Password copied to clipboard (${handoff.loginId || cred?.maskedLoginId}). Paste with Ctrl+V / Cmd+V on the login screen or click Copy User ID below.`
          : `Ready for ${portal.shortName}: User ID (${handoff.loginId}) copied to clipboard. Click Copy Password next when prompted on portal.`;
      setLastHandoffNote(note);
      notify(
        `Launching ${portal.shortName} · ${handoff.clipboardLabel || 'Credentials'} Ready`,
        'success',
        `${handoff.clipboardLabel || 'Login ID'} copied to clipboard for immediate paste.`
      );
    } else if (handoff.status === 'no_credential') {
      setLastHandoffNote(
        `Opened ${portal.shortName} without saved credentials. Save User ID & Password in the Client Credential Vault tab to enable automatic handoff.`
      );
    }

    const logEntry: PortalDiagnosticLog = {
      id: `plog-${uid()}`,
      timestamp: now,
      portal: portal.shortName,
      portalId: portal.id,
      clientCode: cred?.clientCode || selectedClientCode || undefined,
      actor: actorName,
      action: 'Portal Launch',
      url: launchedUrl,
      status: 'Launched',
      message: `Opened ${portal.name} (${launchedUrl})${selectedClientCode ? ` for Client ${selectedClientCode}` : ''}${
        handoff.status === 'ready'
          ? ` with unlocked vault credentials (${handoff.clipboardLabel || 'ID'} clipboard handoff)`
          : ''
      }.`,
    };

    onMutateState(
      (prev) => ({
        ...prev,
        portalLogs: [logEntry, ...(prev.portalLogs || [])].slice(0, 60),
        portalCredentials: (prev.portalCredentials || []).map((c) =>
          c.clientCode === (cred?.clientCode || selectedClientCode) && c.portalId === portal.id
            ? { ...c, lastAccessedAt: now, lastAccessedBy: actorName }
            : c
        ),
      }),
      `Launched ${portal.shortName}${selectedClientCode ? ` for Client ${selectedClientCode}` : ''}`
    );
  };

  const handlePortalLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    portal: GovPortalSpec,
    targetUrl: string,
    credOverride?: PortalCredentialProfile
  ) => {
    const safeUrl = assertSafeHttpsUrl(targetUrl);
    if (!safeUrl) {
      e.preventDefault();
      notify('Blocked Unsafe Portal URL', 'error', 'Only verified HTTPS official portal endpoints are permitted.');
      return;
    }

    const cred = credOverride || clientCredentialsMap.get(portal.id);
    const handoff = preparePortalLaunchHandoff({
      portal,
      targetUrl: safeUrl,
      credential: cred,
      unlockedLoginId: cred ? revealedIds[cred.id] : undefined,
      unlockedPassword: cred ? revealedPasswords[cred.id] : undefined,
      preferredCopy: preferredCopyOrder,
    });

    if (handoff.status === 'locked' && cred) {
      e.preventDefault();
      setSelectedPortalId(portal.id);
      setPendingLaunch({ portal, url: safeUrl, cred });
      setGatePassphrase('');
      setLastHandoffNote(
        `Vault locked for ${portal.shortName}. Enter your Vault Passphrase below to unlock saved credentials and launch.`
      );
      notify(
        `Unlock Vault for ${portal.shortName}`,
        'warning',
        'Enter your Vault Passphrase to decrypt the saved User ID & Password before launching.'
      );
      return;
    }

    finalizePortalHandoff({ portal, launchedUrl: safeUrl, handoff, cred });
  };

  const handleUnlockPendingLaunch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLaunch) return;
    const pass = gatePassphrase.trim();
    if (!pass) {
      notify('Enter Vault Passphrase', 'warning');
      return;
    }

    const { portal, url, cred } = pendingLaunch;
    let uidPlain = revealedIds[cred.id];
    let pwPlain = revealedPasswords[cred.id];

    try {
      if (!uidPlain && cred.encryptedLoginEnvelope) {
        uidPlain = await decryptVaultSecret(cred.encryptedLoginEnvelope, pass);
      }
      if (!pwPlain && cred.encryptedPasswordEnvelope) {
        pwPlain = await decryptVaultSecret(cred.encryptedPasswordEnvelope, pass);
      }
    } catch {
      notify('Incorrect Vault Passphrase', 'error', 'Decryption failed for this saved portal credential.');
      return;
    }

    // Unlock matching credentials across this client in memory simultaneously
    const nextIds: Record<string, string> = { ...(uidPlain ? { [cred.id]: uidPlain } : {}) };
    const nextPws: Record<string, string> = { ...(pwPlain ? { [cred.id]: pwPlain } : {}) };
    for (const item of clientCredentials) {
      if (item.id === cred.id) continue;
      try {
        if (item.encryptedLoginEnvelope && !revealedIds[item.id]) {
          nextIds[item.id] = await decryptVaultSecret(item.encryptedLoginEnvelope, pass);
        }
        if (item.encryptedPasswordEnvelope && !revealedPasswords[item.id]) {
          nextPws[item.id] = await decryptVaultSecret(item.encryptedPasswordEnvelope, pass);
        }
      } catch {
        // Ignore entries encrypted with another passphrase
      }
    }

    setSessionPassphrase(pass);
    setRevealedIds((prev) => ({ ...prev, ...nextIds }));
    setRevealedPasswords((prev) => ({ ...prev, ...nextPws }));

    const readyHandoff = preparePortalLaunchHandoff({
      portal,
      targetUrl: url,
      credential: cred,
      unlockedLoginId: uidPlain,
      unlockedPassword: pwPlain,
      preferredCopy: preferredCopyOrder,
    });

    finalizePortalHandoff({ portal, launchedUrl: url, handoff: readyHandoff, cred });
    setPendingLaunch(null);
    setGatePassphrase('');

    // Open official portal via real <a target="_blank" rel="noopener noreferrer"> without window.open
    if (unlockedLaunchAnchorRef.current) {
      unlockedLaunchAnchorRef.current.href = url;
      unlockedLaunchAnchorRef.current.click();
    }
  };

  const handleRunSandboxAutoFillAndSubmit = (forceAutoSubmitOverride?: boolean) => {
    const spec = activePortal.loginFormSpec;
    const cred = activeCredential;
    const loginVal = (cred && revealedIds[cred.id]) || getRegistrationForPortal(activePortal);
    const pwVal = cred ? revealedPasswords[cred.id] : undefined;

    if (!loginVal && !pwVal) {
      notify(
        'Unlock or Save Credentials First',
        'warning',
        'Unlock the Client Credential Vault so the form auto-fill verifier can bind your saved User ID & Password.'
      );
      return;
    }

    const allowSubmit =
      typeof forceAutoSubmitOverride === 'boolean'
        ? forceAutoSubmitOverride
        : Boolean(spec.autoSubmitAllowed && !spec.requiresOtpOrCaptcha);

    const outcome = applyCredentialAutoFillToForm({
      root: verifyFormRef.current,
      formSpec: {
        ...spec,
        autoSubmitAllowed: allowSubmit ? true : spec.autoSubmitAllowed,
        requiresOtpOrCaptcha: allowSubmit ? false : spec.requiresOtpOrCaptcha,
      },
      loginId: loginVal,
      password: pwVal,
      allowAutoSubmit: allowSubmit,
    });
    setLastAutoFillOutcome(outcome);
    if (outcome.submitted) {
      notify(`Auto-Filled & Submitted ${activePortal.shortName} Verification Form`, 'success');
    } else if (outcome.usernameFilled || outcome.passwordFilled) {
      notify(
        `Auto-Filled ${activePortal.shortName} Fields`,
        'info',
        outcome.blockedReason || 'Ready for OTP/CAPTCHA verification.'
      );
    }
  };

  const handleSaveCredentialProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClientCode) {
      notify('Select a Client First', 'warning', 'Credential profiles are strictly scoped per client.');
      return;
    }

    const existingForPortal =
      (editingCredentialId && (state.portalCredentials || []).find((c) => c.id === editingCredentialId)) ||
      activeCredential;

    const cleanLogin = loginIdInput.trim();
    const cleanPassInput = passwordInput.trim();
    const cleanVaultKey = passphraseInput.trim() || sessionPassphrase.trim();

    if (!cleanLogin && !existingForPortal?.encryptedLoginEnvelope) {
      notify('Enter Portal User ID / Login ID', 'error');
      return;
    }

    if ((cleanLogin || cleanPassInput) && cleanVaultKey.length < 6) {
      notify(
        'Vault Passphrase Required (min 6 chars)',
        'error',
        'Used to encrypt User ID and Password locally with AES-256-GCM PBKDF2.'
      );
      return;
    }

    try {
      const loginEnvelope = cleanLogin
        ? await encryptVaultSecret(cleanLogin, cleanVaultKey, 'Portal Login User ID')
        : existingForPortal?.encryptedLoginEnvelope;

      const passwordEnvelope = cleanPassInput
        ? await encryptVaultSecret(cleanPassInput, cleanVaultKey, 'Portal Password')
        : existingForPortal?.encryptedPasswordEnvelope;

      const now = new Date().toISOString();
      const regId = getRegistrationForPortal(activePortal);
      const profileId = existingForPortal?.id || `pcred-${uid()}`;

      const nextProfile: PortalCredentialProfile = {
        id: profileId,
        clientCode: selectedClientCode,
        portalId: activePortal.id,
        portalName: activePortal.name,
        portalCategory: activePortal.category,
        portalUrl: activePortal.officialUrl,
        registrationIdentifier: regId || undefined,
        maskedLoginId: cleanLogin
          ? maskLoginIdentifier(cleanLogin)
          : existingForPortal?.maskedLoginId || 'Configured',
        encryptedLoginEnvelope: loginEnvelope,
        encryptedPasswordEnvelope: passwordEnvelope,
        hasEncryptedPassword: Boolean(passwordEnvelope),
        authType: authTypeInput,
        signatoryName: signatoryInput.trim() || (clientProfile as any)?.authorizedSignatory || '',
        notes: notesInput.trim(),
        lastAccessedAt: existingForPortal?.lastAccessedAt,
        lastAccessedBy: existingForPortal?.lastAccessedBy,
        updatedAt: now,
      };

      const logEntry: PortalDiagnosticLog = {
        id: `plog-${uid()}`,
        timestamp: now,
        portal: activePortal.shortName,
        portalId: activePortal.id,
        clientCode: selectedClientCode,
        actor: actorName,
        action: 'Credential Updated',
        url: activePortal.officialUrl,
        status: 'Launched',
        message: `${existingForPortal ? 'Modified' : 'Saved'} AES-256-GCM encrypted profile (${nextProfile.maskedLoginId}${passwordEnvelope ? ' + Password' : ''}) for Client ${selectedClientCode}.`,
      };

      onMutateState(
        (prev) => {
          const others = (prev.portalCredentials || []).filter(
            (c) => c.id !== profileId && !(c.clientCode === selectedClientCode && c.portalId === activePortal.id)
          );
          return {
            ...prev,
            portalCredentials: [nextProfile, ...others],
            portalLogs: [logEntry, ...(prev.portalLogs || [])].slice(0, 60),
          };
        },
        `${existingForPortal ? 'Modified' : 'Saved'} encrypted ${activePortal.shortName} credentials for Client ${selectedClientCode}`
      );

      // Keep newly saved credentials unlocked in current active session memory & browser manager
      if (cleanVaultKey) setSessionPassphrase(cleanVaultKey);
      if (cleanLogin) setRevealedIds((prev) => ({ ...prev, [profileId]: cleanLogin }));
      if (cleanPassInput) setRevealedPasswords((prev) => ({ ...prev, [profileId]: cleanPassInput }));
      if (cleanLogin && cleanPassInput) {
        syncBrowserPasswordManager(activePortal, cleanLogin, cleanPassInput);
      }

      setEditingCredentialId(null);
      setLoginIdInput('');
      setPasswordInput('');
      setPassphraseInput('');
      setPendingLaunch(null);
      notify(
        existingForPortal ? 'Portal Profile Modified in Storage' : 'Encrypted Portal Profile Saved',
        'success',
        `Persisted locally for Client ${selectedClientCode} & unlocked for quick portal launch.`
      );
    } catch (err: any) {
      notify('Encryption Failed', 'error', err?.message || 'Unable to encrypt portal credentials.');
    }
  };

  const handleDeleteCredentialProfile = (cred: PortalCredentialProfile) => {
    const now = new Date().toISOString();
    const logEntry: PortalDiagnosticLog = {
      id: `plog-${uid()}`,
      timestamp: now,
      portal: cred.portalName,
      portalId: cred.portalId,
      clientCode: cred.clientCode,
      actor: actorName,
      action: 'Credential Deleted',
      url: cred.portalUrl,
      status: 'Launched',
      message: `Deleted saved credential profile (${cred.maskedLoginId}) for Client ${cred.clientCode} from storage.`,
    };

    onMutateState(
      (prev) => ({
        ...prev,
        portalCredentials: (prev.portalCredentials || []).filter((c) => c.id !== cred.id),
        portalLogs: [logEntry, ...(prev.portalLogs || [])].slice(0, 60),
      }),
      `Deleted ${cred.portalName} credential profile for Client ${cred.clientCode}`
    );

    setRevealedIds((prev) => {
      const next = { ...prev };
      delete next[cred.id];
      return next;
    });
    setRevealedPasswords((prev) => {
      const next = { ...prev };
      delete next[cred.id];
      return next;
    });
    if (editingCredentialId === cred.id) {
      resetFormToNew();
    }
    notify('Credential Removed from Storage', 'info', `${cred.portalName} (${cred.clientCode}) deleted.`);
  };

  const handleUnlockCredentials = async (targetCreds: PortalCredentialProfile[]) => {
    const pass = revealPassphrase.trim() || sessionPassphrase.trim();
    if (!pass) {
      notify('Enter Vault Passphrase to Unlock Credentials', 'warning');
      return;
    }
    let unlockedCount = 0;
    const nextIds: Record<string, string> = {};
    const nextPws: Record<string, string> = {};
    for (const cred of targetCreds) {
      try {
        if (cred.encryptedLoginEnvelope) {
          nextIds[cred.id] = await decryptVaultSecret(cred.encryptedLoginEnvelope, pass);
          unlockedCount++;
        }
        if (cred.encryptedPasswordEnvelope) {
          nextPws[cred.id] = await decryptVaultSecret(cred.encryptedPasswordEnvelope, pass);
        }
      } catch {
        // Continue attempting remaining entries in case passphrases differ
      }
    }

    if (unlockedCount === 0) {
      notify('Incorrect Vault Passphrase', 'error', 'PBKDF2 / AES-GCM decryption failed for saved profiles.');
      return;
    }

    setSessionPassphrase(pass);
    setRevealedIds((prev) => ({ ...prev, ...nextIds }));
    setRevealedPasswords((prev) => ({ ...prev, ...nextPws }));
    if (pendingLaunch && (nextIds[pendingLaunch.cred.id] || nextPws[pendingLaunch.cred.id])) {
      setPendingLaunch(null);
    }
    notify(`Unlocked ${unlockedCount} Credential Profile(s)`, 'success', 'User IDs and saved passwords are ready for portal launch & auto-fill.');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Universal Government Portal Login & Client Credential Manager"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-[#0f2145] text-[#f5d061] shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-slate-100 uppercase tracking-wide truncate">
                Universal Government Portal Access &amp; Client Credential Vault
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Add, Modify &amp; Delete encrypted User IDs &amp; Passwords in local storage · Instant clipboard handoff on official HTTPS portal launch
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Client Context Selector */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs">
              <Building2 className="w-3.5 h-3.5 text-[#881337]" />
              <select
                value={selectedClientCode}
                onChange={(e) => {
                  setSelectedClientCode(e.target.value);
                  setRevealedIds({});
                  setRevealedPasswords({});
                  setLastHandoffNote('');
                  setHandoffSession(null);
                  setPendingLaunch(null);
                  setLastAutoFillOutcome(null);
                }}
                aria-label="Portal Client Context"
                className="bg-transparent font-bold text-slate-800 dark:text-slate-100 focus:outline-none max-w-[220px]"
              >
                <option value="">Select Client Profile...</option>
                {(clients.length > 0 ? clients : state.deductors).map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} · {c.name || c.pan}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Government Portal Manager"
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Client Statutory Registration + Quick Unlock Strip */}
        <div className="px-5 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-[11px]">
            <span className="font-sans font-bold text-slate-700 dark:text-slate-200">
              {clientProfile ? clientProfile.name : 'No client selected'}
            </span>
            {clientProfile && (
              <>
                <span className="text-slate-500 dark:text-slate-400">
                  PAN: <strong className="text-slate-900 dark:text-slate-100">{showSensitiveRegs ? (clientProfile.pan || '—') : maskLoginIdentifier(clientProfile.pan || '')}</strong>
                </span>
                {clientProfile.tan && (
                  <span className="text-slate-500 dark:text-slate-400">
                    TAN: <strong className="text-slate-900 dark:text-slate-100">{showSensitiveRegs ? clientProfile.tan : maskLoginIdentifier(clientProfile.tan)}</strong>
                  </span>
                )}
                {clientProfile.gstin && (
                  <span className="text-slate-500 dark:text-slate-400">
                    GSTIN: <strong className="text-slate-900 dark:text-slate-100">{showSensitiveRegs ? clientProfile.gstin : maskLoginIdentifier(clientProfile.gstin)}</strong>
                  </span>
                )}
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <div className="inline-flex items-center gap-1.5">
              <input
                type="password"
                value={revealPassphrase}
                onChange={(e) => setRevealPassphrase(e.target.value)}
                placeholder="Vault Passphrase to unlock..."
                className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 bg-slate-50 dark:bg-slate-800 text-xs w-44"
              />
              <button
                type="button"
                onClick={() => void handleUnlockCredentials(clientCredentials)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white font-bold cursor-pointer"
              >
                <Unlock className="w-3 h-3" />
                <span>Unlock Vault</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowSensitiveRegs((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              {showSensitiveRegs ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
              <span>{showSensitiveRegs ? 'Mask IDs' : 'Show Reg IDs'}</span>
            </button>
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>AES-256-GCM Encrypted</span>
            </span>
          </div>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Left: Official Government Portal Directory */}
          <div className="w-full lg:w-[330px] border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 flex flex-col bg-slate-50/70 dark:bg-slate-950/40">
            <div className="p-3 space-y-2 border-b border-slate-200 dark:border-slate-800">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter government portals..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md focus:outline-none focus:border-[#0f2145]"
                />
              </div>
              <div className="flex flex-wrap gap-1">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2 py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-[#0f2145] text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {filteredPortals.map((p) => {
                const isSelected = p.id === activePortal.id;
                const prof = clientCredentialsMap.get(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPortalId(p.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-slate-900 border-[#0f2145] dark:border-[#f5d061] shadow-2xs'
                        : 'border-transparent hover:bg-white dark:hover:bg-slate-900/60 hover:border-slate-200 dark:hover:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {p.shortName}
                      </span>
                      {prof && (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-0.5 shrink-0">
                          <KeyRound className="w-3 h-3" /> {prof.hasEncryptedPassword ? 'ID + Pwd' : 'Vaulted'}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {p.category} · {p.identifierType}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Portal Workspace, Encrypted Vault CRUD & Audit Logs */}
          <div className="flex-1 min-w-0 overflow-y-auto p-5 space-y-4 text-xs">
            {/* Portal Action Hero */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#881337] dark:text-rose-300">
                    {activePortal.category} · Identifier: {activePortal.identifierType}
                  </div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                    {activePortal.name}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                    <span>{activePortal.officialUrl}</span>
                    <span>·</span>
                    <span>Auth: {activePortal.authRequirements.join(' / ')}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {safeLoginUrl && (
                    <a
                      href={safeLoginUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handlePortalLinkClick(e, activePortal, safeLoginUrl)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0f2145] hover:bg-[#162d59] text-white font-bold text-xs cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#f5d061]" />
                      <span>
                        {activeCredential
                          ? revealedIds[activeCredential.id] || revealedPasswords[activeCredential.id]
                            ? `Open Login & Auto-Copy ${preferredCopyOrder === 'loginId' ? 'User ID' : 'Password'}`
                            : 'Unlock & Open Login Portal'
                          : 'Open Official Login'}
                      </span>
                    </a>
                  )}
                  {safeOfficialUrl && (
                    <a
                      href={safeOfficialUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => handlePortalLinkClick(e, activePortal, safeOfficialUrl)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-bold text-xs cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Portal Home</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowAutoFillPanel((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold text-xs cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 text-[#881337]" />
                    <span>{showAutoFillPanel ? 'Hide Form Verifier' : 'Auto-Fill & Submit Test'}</span>
                  </button>
                </div>
              </div>

              {/* Hidden anchor used cleanly after inline vault unlock without calling window.open */}
              <a
                ref={unlockedLaunchAnchorRef}
                href={safeLoginUrl || 'https://www.incometax.gov.in/'}
                target="_blank"
                rel="noopener noreferrer"
                className="sr-only"
                aria-hidden="true"
                tabIndex={-1}
              >
                Unlocked Launch Target
              </a>

              {/* Inline Vault Unlock Gate when user clicks a portal link while credentials are still locked */}
              {pendingLaunch && (
                <form
                  onSubmit={(e) => void handleUnlockPendingLaunch(e)}
                  className="p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 text-amber-950 dark:text-amber-100">
                      <Lock className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold">
                          Unlock Saved Vault Credentials for {pendingLaunch.portal.shortName} ({pendingLaunch.cred.maskedLoginId})
                        </div>
                        <div className="text-[11px] text-amber-800 dark:text-amber-300">
                          Enter your Vault Passphrase to decrypt User ID &amp; Password, prepare auto-fill clipboard handoff, and launch the official portal.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingLaunch(null)}
                      className="text-amber-700 hover:text-amber-950 dark:text-amber-300 cursor-pointer"
                      aria-label="Dismiss unlock gate"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      autoFocus
                      value={gatePassphrase}
                      onChange={(e) => setGatePassphrase(e.target.value)}
                      placeholder="Enter Vault Passphrase..."
                      className="flex-1 min-w-[200px] border border-amber-300 dark:border-amber-700 rounded-md px-3 py-1.5 bg-white dark:bg-slate-900 text-xs"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0f2145] text-white font-bold text-xs cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5 text-[#f5d061]" />
                      <span>Unlock, Copy &amp; Launch Portal</span>
                    </button>
                  </div>
                </form>
              )}

              {/* Handoff Bar + Auto-Copy Priority Controls */}
              {(lastHandoffNote || activeCredential) && (
                <div className="p-2.5 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/80 text-emerald-950 dark:text-emerald-100 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="space-y-0.5 min-w-0">
                    <div className="font-semibold">
                      {lastHandoffNote ||
                        (activeCredential
                          ? `${activePortal.shortName} credential linked (${activeCredential.maskedLoginId}) · Form spec ready.`
                          : '')}
                    </div>
                    <div className="text-[10.5px] text-emerald-800 dark:text-emerald-300">
                      {activePortal.loginFormSpec.handoffNote}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <label className="inline-flex items-center gap-1 bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 rounded px-2 py-1 text-[10.5px] font-semibold">
                      <span>On Link Click Copy:</span>
                      <select
                        value={preferredCopyOrder}
                        onChange={(e) => setPreferredCopyOrder(e.target.value as 'password' | 'loginId')}
                        className="bg-transparent font-bold focus:outline-none"
                      >
                        <option value="password">Password First</option>
                        <option value="loginId">User ID First</option>
                      </select>
                    </label>
                    {activeCredential && revealedIds[activeCredential.id] && (
                      <button
                        type="button"
                        onClick={() => void handleCopyText(revealedIds[activeCredential.id], 'User ID')}
                        className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-emerald-300 font-bold cursor-pointer"
                      >
                        1. Copy User ID
                      </button>
                    )}
                    {activeCredential && revealedPasswords[activeCredential.id] && (
                      <button
                        type="button"
                        onClick={() => void handleCopyText(revealedPasswords[activeCredential.id], 'Password')}
                        className="px-2 py-1 rounded bg-emerald-700 text-white font-bold cursor-pointer"
                      >
                        2. Copy Password
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Interactive Login Form Auto-Fill & Submit Verifier */}
              {showAutoFillPanel && (
                <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        Login Form Auto-Fill &amp; Submit Engine · {activePortal.shortName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Targets <code>{activePortal.loginFormSpec.usernameSelector}</code> &amp; <code>{activePortal.loginFormSpec.passwordSelector}</code>. Note: Browsers enforce Same-Origin Policy on external <code>.gov.in</code> tabs, so unlocked vault entries sync cleanly to browser Password Manager + clipboard while this verifier confirms real DOM form fill &amp; OTP/CAPTCHA submit gating.
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRunSandboxAutoFillAndSubmit(false)}
                        className="px-2.5 py-1.5 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                      >
                        Fill Login Form
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRunSandboxAutoFillAndSubmit(true)}
                        className="px-2.5 py-1.5 rounded bg-[#881337] text-white font-bold text-[11px] cursor-pointer"
                      >
                        Auto-Fill &amp; Submit (Verify)
                      </button>
                    </div>
                  </div>

                  <form
                    ref={verifyFormRef}
                    onSubmit={(e) => {
                      e.preventDefault();
                      setSandboxSubmitNotice(
                        `Form submitted locally at ${new Date().toLocaleTimeString()} using ${activePortal.shortName} selector spec.`
                      );
                    }}
                    className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-2.5 rounded-md bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700"
                  >
                    <label className="flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold text-slate-500">Username / ID Field</span>
                      <input
                        type="text"
                        name="userId"
                        id={activePortal.id === 'it_efiling' ? 'panAdhaarUserId' : activePortal.id === 'traces' ? 'userId' : 'username'}
                        placeholder="Populated on Auto-Fill..."
                        className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="text-[10.5px] font-semibold text-slate-500">Password Field</span>
                      <input
                        type="password"
                        name="password"
                        id={activePortal.id === 'it_efiling' ? 'loginPasswordField' : activePortal.id === 'traces' ? 'psw' : 'user_pass'}
                        placeholder="Populated on Auto-Fill..."
                        className="border border-slate-300 dark:border-slate-700 rounded px-2.5 py-1 bg-white dark:bg-slate-900 font-mono text-xs"
                      />
                    </label>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        id={activePortal.id === 'traces' ? 'clickLogin' : undefined}
                        className="w-full px-3 py-1.5 rounded bg-emerald-700 text-white font-bold text-xs cursor-pointer"
                      >
                        Submit Login Form
                      </button>
                    </div>
                  </form>

                  {lastAutoFillOutcome && (
                    <div className="text-[11px] flex flex-wrap items-center gap-3 text-slate-700 dark:text-slate-300">
                      <span>
                        Username Filled: <strong>{lastAutoFillOutcome.usernameFilled ? 'Yes' : 'No'}</strong>
                      </span>
                      <span>
                        Password Filled: <strong>{lastAutoFillOutcome.passwordFilled ? 'Yes' : 'No'}</strong>
                      </span>
                      <span>
                        Submitted: <strong>{lastAutoFillOutcome.submitted ? 'Yes' : 'Paused'}</strong>
                      </span>
                      {lastAutoFillOutcome.blockedReason && (
                        <span className="text-amber-700 dark:text-amber-400 font-semibold">
                          ({lastAutoFillOutcome.blockedReason})
                        </span>
                      )}
                      {sandboxSubmitNotice && (
                        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                          {sandboxSubmitNotice}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Sub-tab Switcher */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
              {[
                { id: 'guide', label: 'Guided Workflow & Launch', icon: <Wrench className="w-3.5 h-3.5" /> },
                { id: 'vault', label: `Client Credential Vault (${clientCredentials.length})`, icon: <Lock className="w-3.5 h-3.5" /> },
                { id: 'audit', label: `Access Audit Log (${clientAuditLogs.length})`, icon: <History className="w-3.5 h-3.5" /> },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveSubTab(t.id as any)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold cursor-pointer ${
                    activeSubTab === t.id
                      ? 'bg-[#881337] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              ))}
            </div>

            {/* TAB 1: GUIDED WORKFLOW */}
            {activeSubTab === 'guide' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500">
                      Client Quick Reference ({selectedClientCode || 'No Client Selected'})
                    </div>
                    <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                      <span>
                        {activePortal.identifierType}:{' '}
                        <strong className="text-[#0f2145] dark:text-[#f5d061]">
                          {getRegistrationForPortal(activePortal) || 'Not Recorded'}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Vault Login ID:{' '}
                        <strong>
                          {activeCredential
                            ? revealedIds[activeCredential.id] || activeCredential.maskedLoginId
                            : 'Not Saved Yet'}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Password:{' '}
                        <strong>
                          {activeCredential?.hasEncryptedPassword
                            ? revealedPasswords[activeCredential.id]
                              ? 'Unlocked'
                              : 'Encrypted (Click Unlock)'
                            : 'Not Saved'}
                        </strong>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {getRegistrationForPortal(activePortal) && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            getRegistrationForPortal(activePortal),
                            activePortal.identifierType
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold text-[11px] cursor-pointer"
                      >
                        <ClipboardCopy className="w-3 h-3" />
                        <span>Copy {activePortal.identifierType}</span>
                      </button>
                    )}
                    {activeCredential && revealedIds[activeCredential.id] && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(revealedIds[activeCredential.id], 'Login ID')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0f2145] text-white font-bold text-[11px] cursor-pointer"
                      >
                        <ClipboardCopy className="w-3 h-3" />
                        <span>Copy Login ID</span>
                      </button>
                    )}
                    {activeCredential && revealedPasswords[activeCredential.id] && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(revealedPasswords[activeCredential.id], 'Password')
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-emerald-600 text-white font-bold text-[11px] cursor-pointer"
                      >
                        <ClipboardCopy className="w-3 h-3" />
                        <span>Copy Password</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      1. Step-by-Step Authorized Login Flow
                    </div>
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activePortal.loginSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      2. Filing, 26AS / AIS &amp; Acknowledgement Workflow
                    </div>
                    <ol className="list-decimal pl-4 space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
                      {activePortal.filingAndDownloadSteps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    3. Common Portal Errors &amp; Practical Fixes
                  </div>
                  <div className="space-y-2">
                    {activePortal.commonErrorsAndFixes.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <span className="font-bold text-rose-700 dark:text-rose-400">
                          {item.error}
                        </span>
                        <span className="text-slate-600 dark:text-slate-300">{item.fix}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: ADD / MODIFY / DELETE STORAGE CREDENTIAL VAULT */}
            {activeSubTab === 'vault' && (
              <div className="space-y-4">
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-amber-950 dark:text-amber-200 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong>Encrypted Credential Storage &amp; Browser Handoff:</strong> User IDs and Portal Passwords are encrypted locally with PBKDF2 + AES-256-GCM before storage (zero plaintext passwords saved). Because browsers enforce Same-Origin Policy on external <code>.gov.in</code> sites, clicking a portal link unlocks and copies your saved Password to clipboard so you can paste directly (<code>Ctrl+V</code>) on the login page.
                  </div>
                </div>

                {/* Saved Credentials Storage List (Add, Modify, Delete, Launch) */}
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      Saved Portal Credentials in Storage ({clientCredentials.length})
                    </div>
                    <button
                      type="button"
                      onClick={resetFormToNew}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add New Credential
                    </button>
                  </div>

                  {clientCredentials.length === 0 ? (
                    <div className="p-5 text-center text-slate-500">
                      No credentials stored for {selectedClientCode || 'this selection'} yet. Use the form below to encrypt &amp; save portal access.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {clientCredentials.map((cred) => {
                        const spec = GOV_PORTAL_DIRECTORY.find((p) => p.id === cred.portalId);
                        const launchHref = assertSafeHttpsUrl(spec?.loginUrl || cred.portalUrl);
                        const unlockedUid = revealedIds[cred.id];
                        const unlockedPw = revealedPasswords[cred.id];
                        const showPwPlain = Boolean(showUnlockedPasswordIds[cred.id]);

                        return (
                          <div
                            key={cred.id}
                            className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{cred.portalName}</span>
                                <span className="font-mono text-[10.5px] text-slate-500">({cred.clientCode})</span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                                <span>
                                  User ID: <strong>{unlockedUid || cred.maskedLoginId}</strong>
                                </span>
                                {cred.hasEncryptedPassword && (
                                  <>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-1">
                                      Pwd:{' '}
                                      <strong>
                                        {unlockedPw ? (showPwPlain ? unlockedPw : '••••••••') : 'Locked'}
                                      </strong>
                                      {unlockedPw && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setShowUnlockedPasswordIds((p) => ({
                                              ...p,
                                              [cred.id]: !p[cred.id],
                                            }))
                                          }
                                          className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                                          title={showPwPlain ? 'Hide Password' : 'Show Password'}
                                        >
                                          {showPwPlain ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                        </button>
                                      )}
                                    </span>
                                  </>
                                )}
                                <span>·</span>
                                <span className="font-sans">{cred.authType}</span>
                              </div>
                              {cred.notes && (
                                <div className="text-[11px] text-slate-500">{cred.notes}</div>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              {unlockedUid && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(unlockedUid, 'Login ID')}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold cursor-pointer"
                                >
                                  Copy ID
                                </button>
                              )}
                              {unlockedPw && (
                                <button
                                  type="button"
                                  onClick={() => void handleCopyText(unlockedPw, 'Password')}
                                  className="px-2 py-1 rounded bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                                >
                                  Copy Pwd
                                </button>
                              )}
                              {launchHref && spec && (
                                <a
                                  href={launchHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => handlePortalLinkClick(e, spec, launchHref, cred)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0f2145] text-white text-[11px] font-bold cursor-pointer"
                                >
                                  <ExternalLink className="w-3 h-3 text-[#f5d061]" />
                                  <span>{unlockedUid || unlockedPw ? 'Login & Auto-Copy' : 'Unlock & Login'}</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => populateFormForModify(cred)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-semibold cursor-pointer"
                                title="Modify stored credential"
                              >
                                <Edit2 className="w-3 h-3" />
                                <span>Modify</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCredentialProfile(cred)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-700 dark:text-rose-400 text-[11px] font-semibold cursor-pointer"
                                title="Delete from storage"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Add / Modify Credential Form */}
                <form
                  onSubmit={(e) => void handleSaveCredentialProfile(e)}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-white dark:bg-slate-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-slate-900 dark:text-slate-100">
                      {editingCredentialId || activeCredential ? 'Modify' : 'Add'} Client Portal Credential ({activePortal.shortName} · {selectedClientCode || 'Select Client'})
                    </div>
                    {editingCredentialId && (
                      <button
                        type="button"
                        onClick={resetFormToNew}
                        className="text-[11px] font-semibold text-slate-500 hover:underline cursor-pointer"
                      >
                        Cancel Edit
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Portal User ID / Login ID *
                      </span>
                      <input
                        type="text"
                        value={loginIdInput}
                        onChange={(e) => setLoginIdInput(e.target.value)}
                        placeholder={
                          activeCredential
                            ? `Keep existing (${activeCredential.maskedLoginId}) or enter new ID`
                            : `e.g. ${getRegistrationForPortal(activePortal) || 'PAN / GST Username'}`
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 bg-slate-50 dark:bg-slate-800 font-mono"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Portal Password (AES-256 Encrypted Locally)
                      </span>
                      <div className="relative">
                        <input
                          type={showFormPassword ? 'text' : 'password'}
                          value={passwordInput}
                          onChange={(e) => setPasswordInput(e.target.value)}
                          placeholder={
                            activeCredential?.hasEncryptedPassword
                              ? 'Leave blank to keep existing encrypted password'
                              : 'Optional — encrypted with AES-256-GCM'
                          }
                          className="w-full border border-slate-300 dark:border-slate-700 rounded-md pl-3 pr-9 py-1.5 bg-slate-50 dark:bg-slate-800 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowFormPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 cursor-pointer"
                          aria-label={showFormPassword ? 'Hide password input' : 'Show password input'}
                        >
                          {showFormPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Encryption Vault Passphrase (min 6 chars)
                      </span>
                      <input
                        type="password"
                        value={passphraseInput}
                        onChange={(e) => setPassphraseInput(e.target.value)}
                        placeholder={
                          sessionPassphrase
                            ? 'Using unlocked session passphrase (or enter new)'
                            : 'Passphrase for PBKDF2 + AES-256-GCM'
                        }
                        className="border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 bg-slate-50 dark:bg-slate-800"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Authorized Signatory / Holder Name
                      </span>
                      <input
                        type="text"
                        value={signatoryInput}
                        onChange={(e) => setSignatoryInput(e.target.value)}
                        placeholder={(clientProfile as any)?.authorizedSignatory || 'Managing Director / Proprietor'}
                        className="border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 bg-slate-50 dark:bg-slate-800"
                      />
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Portal Authentication Method
                      </span>
                      <select
                        value={authTypeInput}
                        onChange={(e) => setAuthTypeInput(e.target.value as any)}
                        className="border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 bg-slate-50 dark:bg-slate-800 font-semibold"
                      >
                        <option value="Password + OTP">Password + OTP (on Official Portal)</option>
                        <option value="DSC Required">Class-3 DSC Required</option>
                        <option value="EVC / Aadhaar OTP">EVC / Aadhaar OTP</option>
                        <option value="Password + CAPTCHA">Password + CAPTCHA</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        Operational Notes
                      </span>
                      <input
                        type="text"
                        value={notesInput}
                        onChange={(e) => setNotesInput(e.target.value)}
                        placeholder="e.g. OTP routed to Managing Partner mobile ending 4412"
                        className="border border-slate-300 dark:border-slate-700 rounded-md px-3 py-1.5 bg-slate-50 dark:bg-slate-800"
                      />
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#881337] hover:bg-[#9f1239] text-white font-bold cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {editingCredentialId || activeCredential
                          ? 'Update Encrypted Credential'
                          : 'Encrypt & Save to Storage'}
                      </span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* TAB 3: AUDIT LOG */}
            {activeSubTab === 'audit' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-[11px] uppercase text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3">Timestamp</th>
                      <th className="py-2 px-3">Client</th>
                      <th className="py-2 px-3">Portal</th>
                      <th className="py-2 px-3">Action</th>
                      <th className="py-2 px-3">User</th>
                      <th className="py-2 px-3">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {clientAuditLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          No portal launch or credential events logged for {selectedClientCode || 'all clients'} yet.
                        </td>
                      </tr>
                    ) : (
                      clientAuditLogs.slice(0, 30).map((log) => (
                        <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2 px-3 font-mono tabular-nums text-[11px]">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="py-2 px-3 font-mono font-bold">{log.clientCode || 'GLOBAL'}</td>
                          <td className="py-2 px-3 font-semibold">{log.portal}</td>
                          <td className="py-2 px-3">{log.action || log.status}</td>
                          <td className="py-2 px-3">{log.actor || 'System'}</td>
                          <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{log.message}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
