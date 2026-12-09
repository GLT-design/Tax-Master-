import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Plus,
  Shield,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AppUser, ClientMaster, ClientPortalCredentialRecord } from '../../types';
import {
  GOV_PORTAL_DIRECTORY,
  decryptVaultSecret,
  encryptVaultSecret,
  maskLoginIdentifier,
} from '../../utils/govPortalDirectory';
import { uid } from '../../utils/tds';

interface ClientPortalCredentialModalProps {
  client: ClientMaster;
  credentials: ClientPortalCredentialRecord[];
  currentUser?: AppUser | null;
  canEdit: boolean;
  onClose: () => void;
  onSaveCredential: (cred: ClientPortalCredentialRecord) => void;
  onDeleteCredential: (credId: string) => void;
  onLogAccess: (credId: string) => void;
}

export const ClientPortalCredentialModal: React.FC<ClientPortalCredentialModalProps> = ({
  client,
  credentials,
  currentUser,
  canEdit,
  onClose,
  onSaveCredential,
  onDeleteCredential,
  onLogAccess,
}) => {
  const clientCreds = useMemo(
    () => credentials.filter((c) => c.clientCode === client.code),
    [credentials, client.code]
  );

  const [passphrase, setPassphrase] = useState('');
  const [selectedPortalId, setSelectedPortalId] = useState(GOV_PORTAL_DIRECTORY[0]?.id || 'it_efiling');
  const [branchOrGstin, setBranchOrGstin] = useState(client.gstin || '');
  const [rawLoginId, setRawLoginId] = useState('');
  const [rawPassword, setRawPassword] = useState('');
  const [authMode, setAuthMode] = useState<ClientPortalCredentialRecord['authMode']>('Password + OTP');
  const [responsibleStaff, setResponsibleStaff] = useState(currentUser?.name || 'Practice Admin');
  const [expiryDate, setExpiryDate] = useState('');
  const [status, setStatus] = useState<ClientPortalCredentialRecord['status']>('Active');
  const [errorMsg, setErrorMsg] = useState('');
  const [revealedMap, setRevealedMap] = useState<Record<string, { login?: string; password?: string }>>({});
  const [copiedId, setCopiedId] = useState<string>('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!canEdit) {
      setErrorMsg('You do not have Edit Portal Credentials permission.');
      return;
    }
    if (passphrase.trim().length < 6) {
      setErrorMsg('Enter an AES-256 Vault Master Passphrase (min 6 characters) before encrypting.');
      return;
    }
    if (!rawLoginId.trim()) {
      setErrorMsg('Portal Login ID / Username is required.');
      return;
    }
    const spec = GOV_PORTAL_DIRECTORY.find((p) => p.id === selectedPortalId) || GOV_PORTAL_DIRECTORY[0];
    try {
      const encryptedLoginEnvelope = await encryptVaultSecret(rawLoginId.trim(), passphrase, 'Portal User ID');
      const encryptedPasswordEnvelope = rawPassword.trim()
        ? await encryptVaultSecret(rawPassword.trim(), passphrase, 'Portal Password')
        : undefined;

      const record: ClientPortalCredentialRecord = {
        id: `cred-${client.code}-${spec.id}-${uid()}`,
        clientId: client.clientId,
        clientCode: client.code,
        branchOrGstin: branchOrGstin.trim() || undefined,
        portalId: spec.id,
        portalName: spec.name,
        portalCategory: spec.category,
        portalUrl: spec.loginUrl,
        registrationIdentifier:
          spec.identifierType === 'GSTIN'
            ? branchOrGstin || client.gstin
            : spec.identifierType === 'TAN'
            ? client.tan
            : client.pan,
        maskedLoginId: maskLoginIdentifier(rawLoginId.trim()),
        encryptedLoginEnvelope,
        encryptedPasswordEnvelope,
        hasEncryptedPassword: Boolean(encryptedPasswordEnvelope),
        authMode,
        responsibleStaff: responsibleStaff.trim() || 'Practice Admin',
        expiryDate: expiryDate || undefined,
        status,
        lastVerifiedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      onSaveCredential(record);
      setRawLoginId('');
      setRawPassword('');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to encrypt portal credential.');
    }
  };

  const handleReveal = async (cred: ClientPortalCredentialRecord) => {
    setErrorMsg('');
    if (revealedMap[cred.id]) {
      setRevealedMap((prev) => {
        const copy = { ...prev };
        delete copy[cred.id];
        return copy;
      });
      return;
    }
    if (passphrase.trim().length < 6) {
      setErrorMsg('Enter the Vault Master Passphrase (top bar) to decrypt and inspect saved secrets.');
      return;
    }
    try {
      const login = cred.encryptedLoginEnvelope
        ? await decryptVaultSecret(cred.encryptedLoginEnvelope, passphrase)
        : cred.maskedLoginId;
      const password = cred.encryptedPasswordEnvelope
        ? await decryptVaultSecret(cred.encryptedPasswordEnvelope, passphrase)
        : '(Not stored)';
      setRevealedMap((prev) => ({ ...prev, [cred.id]: { login, password } }));
      onLogAccess(cred.id);
    } catch {
      setErrorMsg('Decryption failed: Invalid Vault Master Passphrase for this encrypted credential envelope.');
    }
  };

  const handleCopy = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard?.writeText(val).catch(() => undefined);
    setCopiedId(key);
    setTimeout(() => setCopiedId(''), 1600);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-2xl flex flex-col">
        <div className="bg-[#0f2145] text-white px-5 py-3.5 flex items-center justify-between border-b border-[#d4af37]/40">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#881337] flex items-center justify-center">
              <KeyRound className="w-4 h-4 text-[#fff1f2]" />
            </div>
            <div>
              <h3 className="text-sm font-bold">
                Government Portal Credentials Profile Vault · {client.name}
              </h3>
              <p className="text-[11px] text-slate-300 font-mono">
                {client.clientId} · {client.code} · AES-256-GCM + PBKDF2 Encrypted Storage
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                Zero-Plaintext Policy: Passwords are encrypted locally with AES-256-GCM before storage. OTPs, PINs & DSC Private Keys are never stored.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-[#881337]" />
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Vault Master Passphrase"
                className="px-2.5 py-1.5 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-700 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Add Portal Credential Form */}
          {canEdit && (
            <form onSubmit={handleSave} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-bold text-[#0f2145] dark:text-white">
                Add / Rotate Encrypted Portal Profile (Multi-Branch & Multi-GSTIN Supported)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <select
                  value={selectedPortalId}
                  onChange={(e) => setSelectedPortalId(e.target.value)}
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  {GOV_PORTAL_DIRECTORY.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.category} · {p.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={branchOrGstin}
                  onChange={(e) => setBranchOrGstin(e.target.value.toUpperCase())}
                  placeholder="Branch / GSTIN / Unit Scope"
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <input
                  type="text"
                  value={rawLoginId}
                  onChange={(e) => setRawLoginId(e.target.value)}
                  placeholder="Portal Login ID / Username *"
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <input
                  type="password"
                  value={rawPassword}
                  onChange={(e) => setRawPassword(e.target.value)}
                  placeholder="Portal Password (Encrypted on Save)"
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <select
                  value={authMode}
                  onChange={(e) => setAuthMode(e.target.value as ClientPortalCredentialRecord['authMode'])}
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="Password + OTP">Password + OTP</option>
                  <option value="DSC Required">DSC Required</option>
                  <option value="EVC / Aadhaar OTP">EVC / Aadhaar OTP</option>
                  <option value="Password + CAPTCHA">Password + CAPTCHA</option>
                </select>
                <input
                  type="text"
                  value={responsibleStaff}
                  onChange={(e) => setResponsibleStaff(e.target.value)}
                  placeholder="Responsible Staff"
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <input
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  title="Password / Credential Review Expiry Date"
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                />
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ClientPortalCredentialRecord['status'])}
                  className="px-3 py-2 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <option value="Active">Active</option>
                  <option value="Expiring Soon">Expiring Soon</option>
                  <option value="Verification Pending">Verification Pending</option>
                  <option value="Disabled">Disabled</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-2 rounded bg-[#881337] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#6e0f2c]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Encrypt & Save Profile</span>
                </button>
              </div>
            </form>
          )}

          {/* Stored Profiles */}
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
            {clientCreds.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No portal credential profiles saved yet for {client.name}.
              </div>
            ) : (
              clientCreds.map((cred) => {
                const revealed = revealedMap[cred.id];
                return (
                  <div key={cred.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 font-bold text-[#0f2145] dark:text-white">
                        <span>{cred.portalName}</span>
                        {cred.branchOrGstin && (
                          <span className="font-mono text-[11px] text-[#881337] dark:text-rose-300">
                            · {cred.branchOrGstin}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span className="font-mono">Login: {revealed?.login || cred.maskedLoginId}</span>
                        <span>·</span>
                        <span>{cred.authMode}</span>
                        <span>·</span>
                        <span>Staff: {cred.responsibleStaff}</span>
                        <span>·</span>
                        <span className="font-semibold text-slate-700 dark:text-slate-300">{cred.status}</span>
                        {cred.expiryDate && (
                          <>
                            <span>·</span>
                            <span className="font-mono">Review: {cred.expiryDate}</span>
                          </>
                        )}
                      </div>
                      {revealed && (
                        <div className="mt-1.5 p-2 rounded bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-wrap items-center gap-3 font-mono text-[11px]">
                          <span>User: {revealed.login}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(revealed.login || '', `${cred.id}-u`)}
                            className="text-[#0f2145] dark:text-sky-300 flex items-center gap-1"
                          >
                            {copiedId === `${cred.id}-u` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>Copy ID</span>
                          </button>
                          <span>Pwd: {revealed.password}</span>
                          <button
                            type="button"
                            onClick={() => handleCopy(revealed.password || '', `${cred.id}-p`)}
                            className="text-[#881337] dark:text-rose-300 flex items-center gap-1"
                          >
                            {copiedId === `${cred.id}-p` ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            <span>Copy Pwd</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleReveal(cred)}
                        className="px-2.5 py-1.5 rounded border border-slate-300 dark:border-slate-700 text-xs font-semibold flex items-center gap-1 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        {revealed ? <EyeOff className="w-3.5 h-3.5" /> : cred.hasEncryptedPassword ? <Unlock className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{revealed ? 'Hide' : 'Unlock'}</span>
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onDeleteCredential(cred.id)}
                          className="p-1.5 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                          title="Delete encrypted credential profile"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
