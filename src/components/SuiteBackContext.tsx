import React, { createContext, useContext, useEffect, useRef } from 'react';

export interface SuiteSubBackHandler {
  label: string;
  onBack: () => void;
}

export interface SuiteBackContextValue {
  subBack: SuiteSubBackHandler | null;
  registerSubBack: (id: string, handler: SuiteSubBackHandler | null) => void;
  previousMenuLabel: string | null;
  canGoPreviousMenu: boolean;
  goPreviousMenu: () => void;
  goMainMenu: () => void;
}

export const SuiteBackContext = createContext<SuiteBackContextValue>({
  subBack: null,
  registerSubBack: () => {},
  previousMenuLabel: null,
  canGoPreviousMenu: false,
  goPreviousMenu: () => {},
  goMainMenu: () => {},
});

/**
 * Registers an in-suite subfolder / sub-view Back handler with SuiteShell so
 * clicking "Back to Previous Menu" cleanly steps out of sub-views/subfolders
 * in LIFO order before popping the top-level menu stack or returning to Main Menu.
 */
export function useSuiteBackNavigation(
  id: string,
  active: boolean,
  label: string,
  onBack: () => void
) {
  const { registerSubBack } = useContext(SuiteBackContext);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) {
      registerSubBack(id, null);
      return;
    }
    registerSubBack(id, {
      label,
      onBack: () => onBackRef.current(),
    });
    return () => {
      registerSubBack(id, null);
    };
  }, [id, active, label, registerSubBack]);
}

export const useSuiteBackContext = () => useContext(SuiteBackContext);
