import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { AiWorkforceStore } from '../server/aiWorkforceStore';
import { runDepartmentJRegulatoryIntelAgent } from '../server/deptRegulatoryIntelEngine';
import { compileWorkingPaperPack } from '../server/workpaperCompiler';
import { createEmptySuiteAccess } from '../src/utils/accessGovernanceEngine';
import { blankState } from '../src/utils/tds';
import { AppUser, ClientMaster } from '../src/types';
import { createTaxMasterApp } from '../server';

let passed = 0;

async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err: any) {
    console.error(`FAIL: ${name}`);
    console.error(err?.stack || err);
    process.exitCode = 1;
  }
}

function makeClient(code: string): ClientMaster {
  return {
    clientId: `CL-${code}`,
    code,
    name: `Client ${code} Pvt Ltd`,
    tradeName: `Client ${code}`,
    pan: 'AABCT1234F',
    tan: 'DELA12345E',
    gstin: '27AABCT1234F1Z5',
    category: 'Corporate',
    constitution: 'Private Limited Company',
    address: 'Fort, Mumbai',
    state: 'Maharashtra',
    pinCode: '400001',
    contactPerson: 'Director',
    mobile: '9876543210',
    email: `dir.${code.toLowerCase()}@client.local`,
    dateOfIncorporation: '2020-04-01',
    itWardCircle: 'Ward 1(1)',
    active: true,
    archived: false,
    updatedAt: '2026-04-01T00:00:00.000Z',
    suitesActive: { gst: true, incometax: true, tds: true, accounting: true, audit: true },
  };
}

function makeOperator(overrides: Partial<AppUser> = {}): AppUser {
  return {
    id: 'usr-op-phase7',
    name: 'Research Associate',
    username: 'resops.p7',
    email: 'resops.p7@firm.local',
    role: 'Team Leader',
    roleCategory: 'Team Leader',
    accountStatus: 'Active',
    active: true,
    canLogin: true,
    authVersion: 1,
    suiteAccess: { ...createEmptySuiteAccess(), utilities: true, incometax: true, audit: true, updates: true },
    allowedClientCodes: ['C001'],
    clientAllocation: {
      mode: 'selected',
      clientCodes: ['C001'],
      clientGroupIds: [],
      departments: [],
      includeNewClientsInScope: false,
    },
    lastLoginAt: '',
    ...overrides,
  };
}

async function runTests() {
  await test('Dept J Regulatory Intel: enforces period lock (2025-26 1961 vs 2026-27 2025) & honest fallback when API key missing', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p7-deptj-'));
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();

      const r1961 = await runDepartmentJRegulatoryIntelAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        query: 'Tax Year Form 26 Sec 44AB saving clause',
        actorId: 'usr-op-phase7',
        actorName: 'Research Associate',
        includeAiSummary: true,
      });

      assert.equal(r1961.governingAct, 'ACT_1961');
      assert.ok(r1961.matchedProvisionMaps.length >= 1);
      assert.ok(r1961.regulatoryRulesCorpus.some((r) => r.id === 'reg-cbdt-1961-44ab'));
      assert.equal(
        r1961.regulatoryRulesCorpus.some((r) => r.id === 'reg-cbdt-2025-cl202'),
        false,
        'TY 2026-27 active Cl. 202 rule must not leak into FY 2025-26'
      );
      assert.ok(Boolean(r1961.aiUnavailableNotice));

      const r2025 = await runDepartmentJRegulatoryIntelAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2026-27',
        query: 'Tax Year Form 26 Cl. 202',
        actorId: 'usr-op-phase7',
        actorName: 'Research Associate',
      });

      assert.equal(r2025.governingAct, 'ACT_2025');
      assert.ok(r2025.regulatoryRulesCorpus.some((r) => r.id === 'reg-cbdt-2025-cl202'));
      assert.equal(
        r2025.regulatoryRulesCorpus.some((r) => r.id === 'reg-cbdt-1961-44ab'),
        false,
        'FY 2025-26 bounded 44AB rule must not appear in TY 2026-27'
      );
    } finally {
      if (prevKey) process.env.GEMINI_API_KEY = prevKey;
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('Workpaper Compiler: builds valid XLSX, OOXML DOCX & JSON with Stage 4 Draft/Authorised watermark', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p7-wpc-'));
    try {
      const store = new AiWorkforceStore(tmpDir);
      const state = blankState();
      const report = await runDepartmentJRegulatoryIntelAgent({
        state,
        store,
        clientCode: 'C001',
        fy: '2025-26',
        query: 'TDS 194C',
        actorId: 'usr-op-phase7',
        actorName: 'Research Associate',
      });

      const xlsxDraft = await compileWorkingPaperPack({
        store,
        workingPaperId: report.workingPaper.id,
        format: 'xlsx',
        actorName: 'Research Associate',
      });
      assert.equal(xlsxDraft.isWatermarkDraft, true);
      assert.match(xlsxDraft.watermarkText, /DRAFT — PENDING PARTNER FINAL AUTHORISATION/);
      const wb = XLSX.read(Buffer.from(xlsxDraft.base64Content, 'base64'), { type: 'buffer' });
      assert.ok(wb.SheetNames.includes('Summary_SignOff'));
      assert.ok(wb.SheetNames.includes('Calc_Traces'));

      const docxDraft = await compileWorkingPaperPack({
        store,
        workingPaperId: report.workingPaper.id,
        format: 'docx',
        actorName: 'Research Associate',
      });
      assert.equal(docxDraft.isWatermarkDraft, true);
      const zip = await JSZip.loadAsync(Buffer.from(docxDraft.base64Content, 'base64'));
      const docXml = await zip.file('word/document.xml')?.async('string');
      assert.ok(docXml && docXml.includes('DRAFT — PENDING PARTNER FINAL AUTHORISATION'));

      // Promote to FINAL_AUTHORISATION and verify Draft watermark clears
      store.saveWorkingPaper({
        ...report.workingPaper,
        approvalStage: 'FINAL_AUTHORISATION',
        authorizedBy: 'Partner CA Ramu',
      });
      const jsonAuth = await compileWorkingPaperPack({
        store,
        workingPaperId: report.workingPaper.id,
        format: 'json',
      });
      assert.equal(jsonAuth.isWatermarkDraft, false);
      assert.match(jsonAuth.watermarkText, /AUTHORISED WORKPAPER/);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  await test('HTTP Integration: Phase 7 Regulatory Intel & Workpaper Export enforce Auth, Dept ACL & Cross-Client IDOR Guard', async () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca360-p7-http-'));
    const { app } = await createTaxMasterApp({
      dataDir: tmpDataDir,
      attachVite: false,
      rootSecretHint: 'phase7-test-secret',
    });
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      const unauth = await fetch(`${baseUrl}/api/ai-workforce/regulatory-intel/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26', query: '44AB' }),
      });
      assert.equal(unauth.status, 401);

      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          loginId: 'admin',
          password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        }),
      });
      const adminToken = ((await adminLogin.json()) as any).sessionToken as string;

      const seededState = blankState();
      seededState.clients = [makeClient('C001'), makeClient('C002')];
      await fetch(`${baseUrl}/api/tds/state`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify(seededState),
      });

      await fetch(`${baseUrl}/api/governance/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          user: makeOperator({
            id: 'usr-c1-p7',
            username: 'c1.p7',
            email: 'c1.p7@firm.local',
            password: 'Password@123',
            allowedClientCodes: ['C001'],
            aiWorkforceAccess: {
              enabled: true,
              maxAutonomyLevel: 2,
              allowedDepartments: ['J_LEGAL_RESEARCH'],
              canApproveStage3: false,
              canAuthorizeStage4: false,
              dailyJobLimit: 50,
              monthlyTokenQuota: 100000,
            },
          }),
        }),
      });

      const tokC1 = (
        (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ loginId: 'c1.p7', password: 'Password@123' }),
          })
        ).json()) as any
      ).sessionToken as string;

      // Admin creates a C002 working paper
      const adminRunRes = await fetch(`${baseUrl}/api/ai-workforce/regulatory-intel/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ clientCode: 'C002', fy: '2026-27', query: 'Tax Year' }),
      });
      assert.equal(adminRunRes.status, 200);
      const c2WpId = ((await adminRunRes.json()) as any).report.workingPaper.id as string;

      // Operator restricted to C001 tries exporting C002 working paper -> 403 CLIENT_SCOPE_DENIED
      const idorRes = await fetch(`${baseUrl}/api/ai-workforce/working-papers/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokC1}` },
        body: JSON.stringify({ workingPaperId: c2WpId, format: 'docx' }),
      });
      assert.equal(idorRes.status, 403);
      assert.equal(((await idorRes.json()) as any).code, 'CLIENT_SCOPE_DENIED');

      // Operator runs Dept J for C001 and exports XLSX cleanly
      const c1RunRes = await fetch(`${baseUrl}/api/ai-workforce/regulatory-intel/run`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokC1}` },
        body: JSON.stringify({ clientCode: 'C001', fy: '2025-26', query: '44AB' }),
      });
      assert.equal(c1RunRes.status, 200);
      const c1WpId = ((await c1RunRes.json()) as any).report.workingPaper.id as string;

      const exportOk = await fetch(`${baseUrl}/api/ai-workforce/working-papers/export`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokC1}` },
        body: JSON.stringify({ workingPaperId: c1WpId, format: 'xlsx' }),
      });
      assert.equal(exportOk.status, 200);
      const exportBody = (await exportOk.json()) as any;
      assert.equal(exportBody.success, true);
      assert.equal(exportBody.exportPack.isWatermarkDraft, true);
    } finally {
      server.close();
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  console.log(`\nPhase 7 Suite Summary: ${passed} passed`);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
