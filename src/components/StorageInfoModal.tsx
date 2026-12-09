import React from 'react';
import { X, Cloud, Database, HardDrive, Share2, CheckCircle2, RefreshCw } from 'lucide-react';
import { ServerInfoResponse } from '../utils/sync';

interface StorageInfoModalProps {
  serverInfo: ServerInfoResponse | null;
  onClose: () => void;
  onForceSync: () => void;
  isSyncing: boolean;
}

export const StorageInfoModal: React.FC<StorageInfoModalProps> = ({
  serverInfo,
  onClose,
  onForceSync,
  isSyncing,
}) => {
  const currentUrl = window.location.href;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-xl w-full border-t-4 border-t-[#0f2145] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70">
          <div className="flex items-center gap-2">
            <Cloud className="w-5 h-5 text-[#0f2145] dark:text-[#f5d061]" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Cloud Storage &amp; Multi-User Sync Details
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 text-xs">
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 rounded-lg text-emerald-950 dark:text-emerald-200 flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <strong className="block text-emerald-900 dark:text-emerald-300">
                Live Centralized Database Active
              </strong>
              <p className="text-[11.5px] text-emerald-800 dark:text-emerald-200/90 leading-relaxed">
                When you share this URL, your colleagues and clients access the exact same live database. Changes made by anyone are automatically saved to the server and auto-update for everyone using this link.
              </p>
            </div>
          </div>

          {/* Technical storage specs */}
          <div className="space-y-2 border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300">
            <div className="font-bold text-slate-900 dark:text-slate-100 text-xs flex items-center gap-1.5 pb-2 border-b border-slate-200 dark:border-slate-700">
              <Database className="w-4 h-4 text-[#0f2145] dark:text-[#f5d061]" />
              Where is the data saved?
            </div>

            <div className="space-y-2 pt-1 text-[11.5px]">
              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400 block">Service Application URL:</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 break-all bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 block mt-0.5">
                  {currentUrl}
                </span>
              </div>

              <div>
                <span className="font-semibold text-slate-500 dark:text-slate-400 block">Server Persistent Storage Path:</span>
                <span className="font-mono text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-900 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 block mt-0.5">
                  {serverInfo?.relativeStoragePath || 'data/tds_compliance_state.json'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="font-semibold text-slate-500 dark:text-slate-400 block">Database Revision:</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    Rev #{serverInfo?.revision ?? 1}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-slate-500 dark:text-slate-400 block">Last Cloud Sync:</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {serverInfo?.lastModified
                      ? new Date(serverInfo.lastModified).toLocaleTimeString()
                      : 'Just now'}
                  </span>
                </div>
              </div>

              <div className="pt-1">
                <span className="font-semibold text-slate-500 dark:text-slate-400 block">Redundant Local Backup:</span>
                <span className="text-slate-600 dark:text-slate-400">
                  Browser storage (<code className="text-slate-800 dark:text-slate-200 font-mono">localStorage.tdsComplianceV3</code>) is also synchronized as an instant offline backup.
                </span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-between pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              onClick={onForceSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Force Cloud Sync'}</span>
            </button>

            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-md bg-[#0f2145] text-white font-bold hover:bg-[#162d59] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
