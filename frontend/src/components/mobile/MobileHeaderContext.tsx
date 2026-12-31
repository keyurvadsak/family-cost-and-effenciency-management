import React, { createContext, useCallback, useContext, useState } from 'react';

export interface MobileOverflowAction {
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export interface MobileSubHeaderConfig {
  title: string;
  subtitle?: string;
  onBack: () => void;
  overflowActions?: MobileOverflowAction[];
}

interface MobileHeaderContextValue {
  subHeader: MobileSubHeaderConfig | null;
  setSubHeader: (cfg: MobileSubHeaderConfig | null) => void;
}

const MobileHeaderContext = createContext<MobileHeaderContextValue>({
  subHeader: null,
  setSubHeader: () => {},
});

export function MobileHeaderProvider({ children }: { children: React.ReactNode }) {
  const [subHeader, setSubHeaderState] = useState<MobileSubHeaderConfig | null>(null);

  const setSubHeader = useCallback((cfg: MobileSubHeaderConfig | null) => {
    setSubHeaderState(cfg);
  }, []);

  return (
    <MobileHeaderContext.Provider value={{ subHeader, setSubHeader }}>
      {children}
    </MobileHeaderContext.Provider>
  );
}

export function useMobileHeader() {
  return useContext(MobileHeaderContext);
}
