import type { AppState } from '../types';

/* ============================================================================
 * GOOGLE DRIVE REST API v3 ADAPTER
 * ========================================================================== */

export interface GoogleDriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  modifiedTime?: string;
  webViewLink?: string;
  isFolder: boolean;
}

export async function listDriveFiles(
  accessToken: string,
  params?: { searchQuery?: string; onlyFolders?: boolean; pageSize?: number }
): Promise<GoogleDriveFileItem[]> {
  const filters: string[] = ['trashed = false'];
  if (params?.onlyFolders) {
    filters.push("mimeType = 'application/vnd.google-apps.folder'");
  }
  if (params?.searchQuery?.trim()) {
    const safeQ = params.searchQuery.trim().replace(/'/g, "\\'");
    filters.push(`name contains '${safeQ}'`);
  }

  const url = new URL('https://www.googleapis.com/drive/v3/files');
  url.searchParams.set('q', filters.join(' and '));
  url.searchParams.set('pageSize', String(params?.pageSize || 30));
  url.searchParams.set('orderBy', 'folder,modifiedTime desc');
  url.searchParams.set('fields', 'files(id,name,mimeType,size,modifiedTime,webViewLink)');

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google Drive API error (HTTP ${res.status})`);
  }

  return Array.isArray(json.files)
    ? json.files.map((f: any) => ({
        id: String(f.id || ''),
        name: String(f.name || 'Untitled'),
        mimeType: String(f.mimeType || 'application/octet-stream'),
        sizeBytes: f.size ? Number(f.size) : undefined,
        modifiedTime: f.modifiedTime ? String(f.modifiedTime) : undefined,
        webViewLink: f.webViewLink ? String(f.webViewLink) : undefined,
        isFolder: f.mimeType === 'application/vnd.google-apps.folder',
      }))
    : [];
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  parentFolderId?: string
): Promise<GoogleDriveFileItem> {
  const metadata: Record<string, any> = {
    name: name.trim() || 'CA360 Client Folder',
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentFolderId) {
    metadata.parents = [parentFolderId];
  }

  const res = await fetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(metadata),
    }
  );
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Failed creating Drive folder (HTTP ${res.status})`);
  }
  return {
    id: String(json.id),
    name: String(json.name || name),
    mimeType: String(json.mimeType || 'application/vnd.google-apps.folder'),
    modifiedTime: json.modifiedTime,
    webViewLink: json.webViewLink,
    isFolder: true,
  };
}

export async function uploadDriveFile(
  accessToken: string,
  params: {
    name: string;
    content: string | Blob;
    mimeType: string;
    parentFolderId?: string;
  }
): Promise<GoogleDriveFileItem> {
  const metadata: Record<string, any> = { name: params.name };
  if (params.parentFolderId) {
    metadata.parents = [params.parentFolderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  const fileBlob =
    params.content instanceof Blob
      ? params.content
      : new Blob([params.content], { type: params.mimeType });
  form.append('file', fileBlob);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    }
  );
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Failed uploading file to Drive (HTTP ${res.status})`);
  }
  return {
    id: String(json.id),
    name: String(json.name || params.name),
    mimeType: String(json.mimeType || params.mimeType),
    sizeBytes: json.size ? Number(json.size) : undefined,
    modifiedTime: json.modifiedTime,
    webViewLink: json.webViewLink,
    isFolder: false,
  };
}

export async function trashDriveFile(accessToken: string, fileId: string): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ trashed: true }),
    }
  );
  if (!res.ok) {
    const json: any = await res.json().catch(() => ({}));
    throw new Error(json?.error?.message || `Failed moving Drive item to trash (HTTP ${res.status})`);
  }
}

export function buildClientAuditSummaryFileText(
  state: AppState,
  clientCode: string,
  fy: string
): { fileName: string; mimeType: string; content: string } {
  const client = (state.clients || []).find((c) => c.code === clientCode);
  const tdsCount = (state.records || []).filter((r) => (!clientCode || r.code === clientCode) && (!fy || r.fy === fy)).length;
  const gstCount = (state.gstReturns || []).filter((g) => (!clientCode || g.code === clientCode) && (!fy || g.fy === fy)).length;
  const itrCount = (state.itrFilings || []).filter((i) => (!clientCode || i.code === clientCode) && (!fy || i.fy === fy)).length;
  const voucherCount = (state.accountingVouchers || []).filter((v) => (!clientCode || v.code === clientCode) && (!fy || v.fy === fy)).length;
  const openTasks = (state.complianceTasks || []).filter(
    (t) => (!clientCode || t.code === clientCode) && (!fy || t.fy === fy) && t.status !== 'Completed'
  );

  const lines = [
    `# CA360 Practice Compliance & Audit Pack`,
    `- **Client**: ${client ? `${client.name} (${client.code})` : clientCode || 'Firm Portfolio'}`,
    `- **PAN / GSTIN / TAN**: ${client?.pan || 'N/A'} / ${client?.gstin || 'N/A'} / ${client?.tan || 'N/A'}`,
    `- **Financial Year**: ${fy}`,
    `- **Generated At**: ${new Date().toISOString()}`,
    ``,
    `## Suite Record Counts`,
    `- TDS / TCS Return Records: ${tdsCount}`,
    `- GST Return Filings: ${gstCount}`,
    `- Income Tax Return Filings: ${itrCount}`,
    `- Accounting Vouchers: ${voucherCount}`,
    `- Open Compliance Tasks: ${openTasks.length}`,
    ``,
    `## Pending Statutory Tasks`,
    ...(openTasks.length > 0
      ? openTasks.slice(0, 20).map((t) => `- [${t.priority}] ${t.suite}: ${t.title} (Due: ${t.dueDate}, Status: ${t.status})`)
      : ['- No pending tasks for this client & FY.']),
  ];

  const safeCode = (clientCode || 'FIRM').replace(/[^a-zA-Z0-9_-]/g, '_');
  return {
    fileName: `CA360_Audit_Pack_${safeCode}_FY_${fy}.md`,
    mimeType: 'text/markdown',
    content: lines.join('\n'),
  };
}

/* ============================================================================
 * GOOGLE CALENDAR REST API v3 ADAPTER
 * ========================================================================== */

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  startIso: string;
  endIso: string;
  location?: string;
  htmlLink?: string;
  hangoutLink?: string;
  status?: string;
}

export async function listCalendarEvents(
  accessToken: string,
  params?: { calendarId?: string; timeMin?: string; maxResults?: number }
): Promise<GoogleCalendarEventItem[]> {
  const calId = params?.calendarId || 'primary';
  const url = new URL(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events`
  );
  url.searchParams.set('singleEvents', 'true');
  url.searchParams.set('orderBy', 'startTime');
  url.searchParams.set('maxResults', String(params?.maxResults || 25));
  url.searchParams.set(
    'timeMin',
    params?.timeMin || new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  );

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google Calendar API error (HTTP ${res.status})`);
  }

  return Array.isArray(json.items)
    ? json.items.map((ev: any) => ({
        id: String(ev.id || ''),
        summary: String(ev.summary || '(Untitled Event)'),
        description: ev.description ? String(ev.description) : undefined,
        startIso: String(ev.start?.dateTime || ev.start?.date || ''),
        endIso: String(ev.end?.dateTime || ev.end?.date || ''),
        location: ev.location ? String(ev.location) : undefined,
        htmlLink: ev.htmlLink ? String(ev.htmlLink) : undefined,
        hangoutLink: ev.hangoutLink ? String(ev.hangoutLink) : undefined,
        status: ev.status ? String(ev.status) : undefined,
      }))
    : [];
}

export async function createCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    description?: string;
    startIso: string;
    endIso: string;
    location?: string;
    attendeeEmails?: string[];
    attachGoogleMeet?: boolean;
    calendarId?: string;
  }
): Promise<GoogleCalendarEventItem> {
  const calId = params.calendarId || 'primary';
  const body: Record<string, any> = {
    summary: params.summary.trim() || 'CA360 Client Compliance Review',
    description: params.description || '',
    start: { dateTime: params.startIso },
    end: { dateTime: params.endIso },
  };
  if (params.location?.trim()) body.location = params.location.trim();
  if (params.attendeeEmails && params.attendeeEmails.length > 0) {
    body.attendees = params.attendeeEmails
      .map((e) => e.trim())
      .filter(Boolean)
      .map((email) => ({ email }));
  }
  if (params.attachGoogleMeet) {
    body.conferenceData = {
      createRequest: {
        requestId: `ca360-meet-${Date.now().toString(36)}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    };
  }

  const qs = params.attachGoogleMeet ? '?conferenceDataVersion=1' : '';
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calId)}/events${qs}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  const ev: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(ev?.error?.message || `Failed creating Calendar event (HTTP ${res.status})`);
  }

  return {
    id: String(ev.id || ''),
    summary: String(ev.summary || params.summary),
    description: ev.description,
    startIso: String(ev.start?.dateTime || ev.start?.date || params.startIso),
    endIso: String(ev.end?.dateTime || ev.end?.date || params.endIso),
    location: ev.location,
    htmlLink: ev.htmlLink,
    hangoutLink: ev.hangoutLink,
    status: ev.status,
  };
}

export async function deleteCalendarEvent(
  accessToken: string,
  eventId: string,
  calendarId = 'primary'
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok && res.status !== 204) {
    const json: any = await res.json().catch(() => ({}));
    throw new Error(json?.error?.message || `Failed deleting Calendar event (HTTP ${res.status})`);
  }
}

export function buildStatutoryDueEventsForClient(
  state: AppState,
  clientCode: string,
  fy: string
): Array<{
  taskId: string;
  summary: string;
  description: string;
  dueDate: string;
  startIso: string;
  endIso: string;
}> {
  const tasks = (state.complianceTasks || []).filter(
    (t) =>
      (!clientCode || clientCode === 'GENERAL' || t.code === clientCode) &&
      (!fy || t.fy === fy) &&
      t.status !== 'Completed'
  );
  return tasks.slice(0, 15).map((t) => {
    const due = /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)
      ? t.dueDate
      : new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    return {
      taskId: t.id,
      summary: `[CA360 ${t.suite}] ${t.title} (${t.code})`,
      description: `Client: ${t.code}\nFY: ${t.fy}\nPriority: ${t.priority}\nAssigned: ${t.assignedTo}\n${t.remarks || ''}`,
      dueDate: due,
      startIso: `${due}T10:00:00+05:30`,
      endIso: `${due}T10:45:00+05:30`,
    };
  });
}

/* ============================================================================
 * GOOGLE MEET REST API v2 ADAPTER
 * ========================================================================== */

export interface GoogleMeetSpaceInfo {
  name: string;
  meetingUri: string;
  meetingCode: string;
  accessType?: 'OPEN' | 'TRUSTED' | 'RESTRICTED';
}

export interface GoogleMeetConferenceRecord {
  name: string;
  startTime?: string;
  endTime?: string;
  space?: string;
}

export async function createMeetSpace(
  accessToken: string,
  accessType: 'OPEN' | 'TRUSTED' | 'RESTRICTED' = 'TRUSTED'
): Promise<GoogleMeetSpaceInfo> {
  const res = await fetch('https://meet.googleapis.com/v2/spaces', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ config: { accessType } }),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google Meet API error (HTTP ${res.status})`);
  }
  return {
    name: String(json.name || ''),
    meetingUri: String(json.meetingUri || ''),
    meetingCode: String(json.meetingCode || ''),
    accessType: json.config?.accessType || accessType,
  };
}

export async function listRecentConferenceRecords(
  accessToken: string,
  pageSize = 15
): Promise<GoogleMeetConferenceRecord[]> {
  const res = await fetch(
    `https://meet.googleapis.com/v2/conferenceRecords?pageSize=${pageSize}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Failed fetching Meet conference records (HTTP ${res.status})`);
  }
  return Array.isArray(json.conferenceRecords)
    ? json.conferenceRecords.map((c: any) => ({
        name: String(c.name || ''),
        startTime: c.startTime,
        endTime: c.endTime,
        space: c.space,
      }))
    : [];
}

/* ============================================================================
 * GOOGLE SLIDES REST API v1 ADAPTER
 * ========================================================================== */

export interface GoogleSlidesPresentationMeta {
  presentationId: string;
  title: string;
  presentationUrl: string;
  slides: Array<{
    objectId: string;
    slideNumber: number;
    textPreview: string;
  }>;
}

export function extractPresentationId(urlOrId: string): string | null {
  const raw = String(urlOrId || '').trim();
  if (!raw) return null;
  const match = raw.match(/\/presentation\/d\/([a-zA-Z0-9_-]{15,})/);
  if (match?.[1]) return match[1];
  if (/^[a-zA-Z0-9_-]{15,}$/.test(raw)) return raw;
  return null;
}

export async function getPresentation(
  accessToken: string,
  presentationId: string
): Promise<GoogleSlidesPresentationMeta> {
  const res = await fetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.error?.message || `Google Slides API error (HTTP ${res.status})`);
  }

  const slidesRaw: any[] = Array.isArray(json.slides) ? json.slides : [];
  const slides = slidesRaw.map((sl, idx) => {
    const texts: string[] = [];
    for (const el of sl.pageElements || []) {
      const textElements = el.shape?.text?.textElements || [];
      for (const te of textElements) {
        if (te.textRun?.content) texts.push(String(te.textRun.content));
      }
    }
    return {
      objectId: String(sl.objectId || `slide-${idx + 1}`),
      slideNumber: idx + 1,
      textPreview: texts.join('').trim() || '(Blank / Visual Slide)',
    };
  });

  const pid = String(json.presentationId || presentationId);
  return {
    presentationId: pid,
    title: String(json.title || 'Untitled Presentation'),
    presentationUrl: `https://docs.google.com/presentation/d/${pid}/edit`,
    slides,
  };
}

export function buildCaClientSlideDeckRequests(
  state: AppState,
  clientCode: string,
  fy: string
): {
  deckTitle: string;
  slideBodies: Array<{ heading: string; bullets: string }>;
} {
  const client = (state.clients || []).find((c) => c.code === clientCode);
  const clientTitle = client ? `${client.name} (${client.code})` : clientCode || 'Practice Portfolio';
  const tdsCount = (state.records || []).filter((r) => (!clientCode || r.code === clientCode) && (!fy || r.fy === fy)).length;
  const gstCount = (state.gstReturns || []).filter((g) => (!clientCode || g.code === clientCode) && (!fy || g.fy === fy)).length;
  const itrCount = (state.itrFilings || []).filter((i) => (!clientCode || i.code === clientCode) && (!fy || i.fy === fy)).length;
  const vouchers = (state.accountingVouchers || []).filter((v) => (!clientCode || v.code === clientCode) && (!fy || v.fy === fy));
  const openTasks = (state.complianceTasks || []).filter(
    (t) => (!clientCode || t.code === clientCode) && (!fy || t.fy === fy) && t.status !== 'Completed'
  );

  return {
    deckTitle: `CA360 Client Compliance & Audit Review — ${clientTitle} (FY ${fy})`,
    slideBodies: [
      {
        heading: `CA360 Practice Review: ${clientTitle}`,
        bullets: [
          `Financial Year: ${fy}`,
          `PAN: ${client?.pan || 'Not Recorded'} | GSTIN: ${client?.gstin || 'Not Recorded'} | TAN: ${client?.tan || 'Not Recorded'}`,
          `Constitution: ${client?.constitution || 'Entity'}`,
          `Prepared via CA360 AI Workforce · ${new Date().toLocaleDateString('en-IN')}`,
        ].join('\n'),
      },
      {
        heading: 'Statutory Compliance & Books Summary',
        bullets: [
          `• Income Tax Filings (FY ${fy}): ${itrCount} record(s)`,
          `• GST Returns Tracked (FY ${fy}): ${gstCount} filing(s)`,
          `• TDS / TCS Quarterly Returns: ${tdsCount} return(s)`,
          `• Accounting Vouchers Posted: ${vouchers.length} entry(ies)`,
        ].join('\n'),
      },
      {
        heading: `Action Items & Open Statutory Deadlines (${openTasks.length})`,
        bullets:
          openTasks.length > 0
            ? openTasks
                .slice(0, 6)
                .map((t) => `• [${t.priority}] ${t.suite}: ${t.title} — Due ${t.dueDate}`)
                .join('\n')
            : '• All statutory compliance tasks for this period are up to date.',
      },
    ],
  };
}

export async function createCaClientReviewPresentation(
  accessToken: string,
  state: AppState,
  clientCode: string,
  fy: string,
  customTitle?: string
): Promise<GoogleSlidesPresentationMeta> {
  const blueprint = buildCaClientSlideDeckRequests(state, clientCode, fy);
  const title = customTitle?.trim() || blueprint.deckTitle;

  const createRes = await fetch('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title }),
  });
  const created: any = await createRes.json().catch(() => ({}));
  if (!createRes.ok || !created.presentationId) {
    throw new Error(created?.error?.message || `Failed creating presentation (HTTP ${createRes.status})`);
  }

  const presentationId = String(created.presentationId);
  const requests: any[] = [];

  blueprint.slideBodies.forEach((sl, idx) => {
    const slideId = `ca360_sl_${idx + 1}`;
    const titleBoxId = `ca360_tl_${idx + 1}`;
    const bodyBoxId = `ca360_bd_${idx + 1}`;

    requests.push({
      createSlide: {
        objectId: slideId,
        insertionIndex: idx + 1,
        slideLayoutReference: { predefinedLayout: 'TITLE_AND_BODY' },
        placeholderIdMappings: [
          { layoutPlaceholder: { type: 'TITLE', index: 0 }, objectId: titleBoxId },
          { layoutPlaceholder: { type: 'BODY', index: 0 }, objectId: bodyBoxId },
        ],
      },
    });
    requests.push({
      insertText: { objectId: titleBoxId, text: sl.heading, insertionIndex: 0 },
    });
    requests.push({
      insertText: { objectId: bodyBoxId, text: sl.bullets, insertionIndex: 0 },
    });
  });

  // Remove blank initial slide if present so first slide is CA360 Review Cover
  const initialFirstSlideId = created.slides?.[0]?.objectId;
  if (initialFirstSlideId) {
    requests.push({ deleteObject: { objectId: initialFirstSlideId } });
  }

  const batchRes = await fetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );
  if (!batchRes.ok) {
    const errJson: any = await batchRes.json().catch(() => ({}));
    throw new Error(errJson?.error?.message || `Presentation created but failed populating slides (HTTP ${batchRes.status})`);
  }

  return await getPresentation(accessToken, presentationId);
}
