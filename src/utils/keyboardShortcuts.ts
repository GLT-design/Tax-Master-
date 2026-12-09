import { SUITE_REGISTRY, SuiteRegistryItem, isUserAuthorizedForSuite } from '../config/suiteRegistry';
import { AppUser, SuiteId } from '../types';

export interface SuiteShortcutEntry {
  slot: number; // 1..9
  suite: SuiteRegistryItem;
  winLabel: string;
  macLabel: string;
}

export type ShortcutCategory = 'Global' | 'Navigation' | 'Search' | 'Dialogs & Overlays';

export interface ShortcutCatalogItem {
  id: string;
  category: ShortcutCategory;
  winKeys: string;
  macKeys: string;
  action: string;
  description: string;
  scope: string;
  suiteId?: SuiteId;
  availabilityStatus: string;
  isRestricted: boolean;
  isAuthorized: boolean;
}

/**
 * Dynamically maps shortcuts 1..9 strictly to the first 9 suites
 * in the exact Welcome Screen display order (SUITE_REGISTRY).
 */
export function getSuiteShortcutMappings(): SuiteShortcutEntry[] {
  return SUITE_REGISTRY.slice(0, 9).map((suite, idx) => {
    const slot = idx + 1;
    return {
      slot,
      suite,
      winLabel: `Ctrl + Alt + ${slot}`,
      macLabel: `⌘ / Ctrl + ⌥ + ${slot}`,
    };
  });
}

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPod|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || '');
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (
    target.closest(
      '[contenteditable="true"], [role="textbox"], [role="combobox"], [role="spinbutton"], [role="gridcell"]'
    )
  ) {
    return true;
  }
  return false;
}

export function getDigitFromKeyboardEvent(e: KeyboardEvent): number | null {
  if (e.code) {
    const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
    if (m) return Number(m[1]);
  }
  if (/^[1-9]$/.test(e.key)) {
    return Number(e.key);
  }
  return null;
}

/**
 * Returns 1..9 when user presses Ctrl+Alt+1..9 (Windows/Linux) or Cmd+Option+1..9 / Ctrl+Option+1..9 (Mac).
 * Uses !e.repeat to prevent held-key firing and respects editable fields.
 */
export function matchSuiteShortcutSlot(e: KeyboardEvent): number | null {
  if (e.repeat || e.shiftKey) return null;
  const hasPrimaryAndAlt =
    (e.ctrlKey && e.altKey && !e.metaKey) || (e.metaKey && e.altKey && !e.ctrlKey);
  if (!hasPrimaryAndAlt) return null;
  return getDigitFromKeyboardEvent(e);
}

/**
 * Returns true when user presses Ctrl+K (Windows/Linux) or Cmd+K (Mac).
 */
export function matchGlobalSearchShortcut(e: KeyboardEvent): boolean {
  if (e.repeat || e.altKey || e.shiftKey) return false;
  const hasModifier = (e.ctrlKey && !e.metaKey) || (e.metaKey && !e.ctrlKey);
  if (!hasModifier) return false;
  return (e.key || '').toLowerCase() === 'k' || e.code === 'KeyK';
}

/**
 * Returns true when user presses Ctrl+Shift+L (Win/Linux) or Cmd+Shift+L (Mac) to Lock Workspace.
 */
export function matchLockWorkspaceShortcut(e: KeyboardEvent): boolean {
  if (e.repeat || e.altKey || !e.shiftKey) return false;
  const hasModifier = (e.ctrlKey && !e.metaKey) || (e.metaKey && !e.ctrlKey);
  if (!hasModifier) return false;
  return (e.key || '').toLowerCase() === 'l' || e.code === 'KeyL';
}

/**
 * Returns true when user presses Ctrl+/ (or Cmd+/), Shift+?, or F1 (outside editable fields when modifierless)
 * to toggle the centralized Keyboard Shortcuts Reference modal.
 */
export function matchShortcutsHelpShortcut(e: KeyboardEvent): boolean {
  if (e.repeat || e.altKey) return false;
  const hasCtrlOrCmd = (e.ctrlKey && !e.metaKey) || (e.metaKey && !e.ctrlKey);
  if (hasCtrlOrCmd && !e.shiftKey && (e.key === '/' || e.code === 'Slash')) {
    return true;
  }
  if (!e.ctrlKey && !e.metaKey && (e.key === '?' || e.key === 'F1')) {
    return !isEditableEventTarget(e.target);
  }
  return false;
}

/**
 * Builds the authoritative Keyboard Shortcuts Catalog reflecting ONLY genuinely
 * implemented runtime shortcuts and real-time user permission/OS availability.
 */
export function buildKeyboardShortcutsCatalog(
  currentUser: AppUser | null
): ShortcutCatalogItem[] {
  const isMac = isMacPlatform();
  const baseShortcuts: ShortcutCatalogItem[] = [
    {
      id: 'global-search-toggle',
      category: 'Global',
      winKeys: 'Ctrl + K',
      macKeys: '⌘ + K',
      action: 'Open / Toggle Global Search Palette',
      description:
        'Search across authorized clients, PAN/TAN/GSTIN, deductees, returns, vouchers, bank lines, audit papers, payroll, documents & suites.',
      scope: 'Global (Any Unlocked Screen)',
      availabilityStatus: currentUser
        ? isMac
          ? 'Active Globally (Browser address-bar focus may capture)'
          : 'Active Globally (Works across screens)'
        : 'Requires Operator Login',
      isRestricted: !currentUser,
      isAuthorized: Boolean(currentUser),
    },
    {
      id: 'global-shortcuts-help',
      category: 'Global',
      winKeys: 'Ctrl + / or ?',
      macKeys: '⌘ + / or ?',
      action: 'Open Keyboard Shortcuts Reference & Help',
      description:
        'Opens the centralized Keyboard Shortcuts guide across any suite or Welcome Hub (? is suppressed inside typing inputs).',
      scope: 'Global (Welcome & All Suites)',
      availabilityStatus: currentUser ? 'Active Globally (? suppressed while typing)' : 'Active on Unlocked Workspace',
      isRestricted: false,
      isAuthorized: true,
    },
    {
      id: 'global-lock-workspace',
      category: 'Global',
      winKeys: 'Ctrl + Shift + L',
      macKeys: '⌘ + Shift + L',
      action: 'Lock Compliance Workspace Immediately',
      description:
        'Locks the current operator session and opens the Security Vault Gate while preserving unsynced local drafts.',
      scope: 'Global (Signed-In Session)',
      availabilityStatus: currentUser
        ? 'Active Globally (Immediate Vault Lock)'
        : 'Requires Operator Login',
      isRestricted: !currentUser,
      isAuthorized: Boolean(currentUser),
    },
    {
      id: 'dialog-escape',
      category: 'Dialogs & Overlays',
      winKeys: 'Esc',
      macKeys: 'Esc',
      action: 'Close Active Search Palette, Modal or Print Preview',
      description:
        'Safely dismisses the top-most open Global Search Palette, Keyboard Shortcuts dialog, Admin Support window, or Print View.',
      scope: 'Global (Active Overlays)',
      availabilityStatus: 'Active Whenever Overlay Open',
      isRestricted: false,
      isAuthorized: true,
    },
    {
      id: 'search-nav-arrows',
      category: 'Search',
      winKeys: '↑ / ↓',
      macKeys: '↑ / ↓',
      action: 'Move Highlight Through Search Results',
      description:
        'Moves focus up or down across grouped search results and recently accessed records inside Global Search Palette.',
      scope: 'Global Search Palette',
      availabilityStatus: 'Active When Search Palette Open',
      isRestricted: false,
      isAuthorized: true,
    },
    {
      id: 'search-open-enter',
      category: 'Search',
      winKeys: 'Enter',
      macKeys: 'Return / Enter',
      action: 'Open Selected Search Result',
      description:
        'Navigates directly to the highlighted record, client dossier, return tab, or suite (enforcing suite lock authorization).',
      scope: 'Global Search Palette',
      availabilityStatus: 'Active When Result Highlighted',
      isRestricted: false,
      isAuthorized: true,
    },
  ];

  const suiteShortcuts: ShortcutCatalogItem[] = getSuiteShortcutMappings().map((m) => {
    const auth = isUserAuthorizedForSuite(currentUser, m.suite.id);
    return {
      id: `suite-slot-${m.slot}`,
      category: 'Navigation',
      winKeys: m.winLabel,
      macKeys: m.macLabel,
      action: `Open Suite ${m.slot}: ${m.suite.shortName}`,
      description: `${m.suite.name} (${m.suite.subtitle}). Suppressed automatically while typing in input fields or grid cells.`,
      scope: `Suite ${m.slot} (${m.suite.route})`,
      suiteId: m.suite.id,
      availabilityStatus: !currentUser
        ? 'Requires Sign-In (Opens Suite Lock Screen)'
        : auth.authorized
        ? 'Authorized · Suppressed During Typing'
        : `Locked by Role (${auth.reason || 'Access Restricted'})`,
      isRestricted: !auth.authorized,
      isAuthorized: auth.authorized,
    };
  });

  return [...baseShortcuts, ...suiteShortcuts];
}
