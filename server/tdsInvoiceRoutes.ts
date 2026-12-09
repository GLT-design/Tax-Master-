import type express from 'express';
import { extractAndClassifyTdsInvoiceWithAi } from './aiService';
import { authorizeAndMeterAiRequest, SlidingWindowAiRateLimiter } from './aiDlpGuard';
import { AiWorkforceStore } from './aiWorkforceStore';
import { isAdminUser, isClientCodeAllowedForUser } from '../src/utils/accessGovernanceEngine';

export interface TdsInvoiceRoutesDeps {
  requireAuth: (req: express.Request, res: express.Response) => any;
  requireSuiteAccess: (req: express.Request, res: express.Response, suiteId: any) => any;
  getState: () => any;
  mutateState: (updater: (prev: any) => any) => void;
  aiWorkforceStore: AiWorkforceStore;
  aiRateLimiter: SlidingWindowAiRateLimiter;
}

const MAX_INVOICE_BASE64_CHARS = 24 * 1024 * 1024; // ~18 MB binary limit

export function registerTdsInvoiceRoutes(app: express.Express, deps: TdsInvoiceRoutesDeps): void {
  app.post('/api/tds-invoice/analyze', async (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'tds');
    if (!user) return;

    const clientCode = req.body?.clientCode ? String(req.body.clientCode).trim().toUpperCase() : '';
    const state = deps.getState();

    if (clientCode && !isClientCodeAllowedForUser(user, state, clientCode)) {
      res.status(403).json({
        success: false,
        code: 'CLIENT_SCOPE_DENIED',
        error: `Access denied: Client "${clientCode}" is outside your allocated client scope.`,
      });
      return;
    }

    if (
      !authorizeAndMeterAiRequest({
        req,
        res,
        user,
        state,
        store: deps.aiWorkforceStore,
        rateLimiter: deps.aiRateLimiter,
        clientCode: clientCode || 'GENERAL',
        department: 'C_TDS_TCS',
        estimatedTokens: 2200,
        actionLabel: 'TDS_INVOICE_AI_ANALYZE',
      })
    ) {
      return;
    }

    try {
      const fileName = String(req.body?.fileName || '').trim();
      const mimeType = String(req.body?.mimeType || 'application/octet-stream').trim();
      const textContent = req.body?.textContent ? String(req.body.textContent) : undefined;
      const rawBase64 = req.body?.base64Data ? String(req.body.base64Data) : undefined;
      const cleanBase64 = rawBase64
        ? rawBase64.includes(',')
          ? rawBase64.split(',')[1]
          : rawBase64
        : undefined;

      if (!fileName || (!textContent && !cleanBase64)) {
        res.status(400).json({
          success: false,
          error: 'fileName and either textContent or base64Data are required for TDS invoice analysis.',
        });
        return;
      }

      if (cleanBase64 && cleanBase64.length > MAX_INVOICE_BASE64_CHARS) {
        res.status(413).json({
          success: false,
          error: 'Invoice attachment exceeds 18 MB analysis limit.',
        });
        return;
      }

      let aiTimeout: NodeJS.Timeout | null = null;
      const extraction = await Promise.race([
        extractAndClassifyTdsInvoiceWithAi({
          fileName,
          mimeType,
          textContent,
          base64Data: cleanBase64,
          clientContext: req.body?.clientContext && typeof req.body.clientContext === 'object'
            ? {
                clientCode: String(req.body.clientContext.clientCode || clientCode || ''),
                clientName: String(req.body.clientContext.clientName || ''),
                deductorPan: String(req.body.clientContext.deductorPan || ''),
                deductorTan: String(req.body.clientContext.deductorTan || ''),
                deductorGstin: String(req.body.clientContext.deductorGstin || ''),
                deductorCategory: String(req.body.clientContext.deductorCategory || ''),
              }
            : undefined,
        }),
        new Promise<never>((_, reject) => {
          aiTimeout = setTimeout(() => reject(new Error('AI_ANALYSIS_TIMEOUT')), 22000);
        }),
      ]).finally(() => {
        if (aiTimeout) clearTimeout(aiTimeout);
      });

      deps.aiWorkforceStore.appendAuditLog({
        userId: user.id,
        userName: user.name || user.username || 'Operator',
        userRole: user.role || 'Staff',
        clientCode: clientCode || undefined,
        department: 'C_TDS_TCS',
        action: 'TDS_INVOICE_AI_ANALYZE',
        outcome: 'Completed',
        summary: `Analyzed TDS invoice ${fileName}: payee=${extraction.payeeName || 'Unknown'}, nature=${extraction.semanticNatureKey}, confidence=${extraction.confidenceScore}%`,
        redactionApplied: true,
      });

      res.json({
        success: true,
        extraction,
      });
    } catch (err: any) {
      const msg = String(err?.message || 'TDS invoice AI analysis failed');
      const isTimeout = msg.includes('AI_ANALYSIS_TIMEOUT');
      const isKeyMissing = msg.includes('GEMINI_API_KEY');
      res.status(isTimeout ? 504 : isKeyMissing ? 503 : 500).json({
        success: false,
        code: isTimeout ? 'AI_TIMEOUT' : isKeyMissing ? 'AI_UNAVAILABLE' : 'AI_ANALYSIS_ERROR',
        error: isTimeout ? 'AI invoice extraction timed out after 22s; local fallback applied.' : msg,
      });
    }
  });

  app.post('/api/tds-invoice/statutory-update', (req, res) => {
    const user = deps.requireSuiteAccess(req, res, 'tds');
    if (!user) return;

    const action = String(req.body?.action || 'propose').trim();
    const isAdmin = isAdminUser(user);
    if ((action === 'approve' || action === 'reject') && !isAdmin) {
      res.status(403).json({
        success: false,
        error: 'Only Admin or Super Admin can approve or reject statutory TDS rate master updates.',
      });
      return;
    }

    if (action === 'propose') {
      const update = req.body?.update;
      if (!update || !update.notificationOrCircularNo || !update.sectionOrTableItem) {
        res.status(400).json({
          success: false,
          error: 'notificationOrCircularNo and sectionOrTableItem are required.',
        });
        return;
      }
      const nowIso = new Date().toISOString();
      const entry = {
        id: String(update.id || `stat-${Date.now().toString(36)}`),
        source: String(update.source || 'CBDT Notification / Finance Act'),
        notificationOrCircularNo: String(update.notificationOrCircularNo),
        publicationDate: String(update.publicationDate || nowIso.slice(0, 10)),
        effectiveDate: String(update.effectiveDate || nowIso.slice(0, 10)),
        act: update.act === 'ACT_1961' ? 'ACT_1961' : 'ACT_2025',
        sectionOrTableItem: String(update.sectionOrTableItem),
        previousRateOrThreshold: String(update.previousRateOrThreshold || ''),
        newRateOrThreshold: String(update.newRateOrThreshold || ''),
        impactSummary: String(update.impactSummary || ''),
        approvalStatus: 'Pending Approval' as const,
        createdBy: user.name || user.username || 'Operator',
        createdAt: nowIso,
      };
      deps.mutateState((prev) => ({
        ...prev,
        tdsInvoiceStatutoryUpdates: [entry, ...(Array.isArray(prev.tdsInvoiceStatutoryUpdates) ? prev.tdsInvoiceStatutoryUpdates : [])],
      }));
      res.json({ success: true, update: entry });
      return;
    }

    if (action === 'approve' || action === 'reject') {
      const updateId = String(req.body?.updateId || '').trim();
      const nextRule = req.body?.rulePatch;
      if (!updateId) {
        res.status(400).json({ success: false, error: 'updateId is required.' });
        return;
      }
      const nowIso = new Date().toISOString();
      deps.mutateState((prev) => {
        const logs = Array.isArray(prev.tdsInvoiceStatutoryUpdates) ? prev.tdsInvoiceStatutoryUpdates : [];
        const updatedLogs = logs.map((u: any) =>
          u.id === updateId
            ? {
                ...u,
                approvalStatus: action === 'approve' ? 'Approved & Applied' : 'Rejected',
                approvedBy: user.name || user.username || 'Admin',
                approvedAt: nowIso,
              }
            : u
        );

        let master = Array.isArray(prev.tdsInvoiceStatutoryMaster) ? prev.tdsInvoiceStatutoryMaster : [];
        if (action === 'approve' && nextRule && nextRule.id) {
          const exists = master.some((r: any) => r.id === nextRule.id);
          master = exists
            ? master.map((r: any) => (r.id === nextRule.id ? nextRule : r))
            : [nextRule, ...master];
        }

        return {
          ...prev,
          tdsInvoiceStatutoryUpdates: updatedLogs,
          tdsInvoiceStatutoryMaster: master,
        };
      });
      res.json({ success: true, updateId, action });
      return;
    }

    res.status(400).json({ success: false, error: 'Unsupported statutory update action.' });
  });
}
