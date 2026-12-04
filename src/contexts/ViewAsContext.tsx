import { createContext, useContext, useState, ReactNode, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

export interface ViewAsUser {
  id: string;
  email: string;
  full_name: string | null;
  roles: string[];
}

export type SimulatedRole = 'owner' | 'developer' | 'manager' | 'sales_rep' | null;

interface ViewAsContextType {
  viewingAsUser: ViewAsUser | null;
  isViewingAs: boolean;
  isReadOnlyMode: boolean;
  startViewingAs: (user: ViewAsUser) => void;
  stopViewingAs: () => void;
  simulatedRole: SimulatedRole;
  isSimulatingRole: boolean;
  startSimulatingRole: (role: SimulatedRole) => void;
  stopSimulatingRole: () => void;
}

const ViewAsContext = createContext<ViewAsContextType | undefined>(undefined);

export function ViewAsProvider({ children }: { children: ReactNode }) {
  const [viewingAsUser, setViewingAsUser] = useState<ViewAsUser | null>(null);
  const [simulatedRole, setSimulatedRole] = useState<SimulatedRole>(null);
  const navigate = useNavigate();

  const isViewingAs = viewingAsUser !== null;
  const isReadOnlyMode = isViewingAs;
  const isSimulatingRole = simulatedRole !== null;

  const startViewingAs = useCallback((user: ViewAsUser) => {
    setViewingAsUser(user);
    setSimulatedRole(null); // Clear role simulation when viewing as another user
    navigate('/');
  }, [navigate]);

  const stopViewingAs = useCallback(() => {
    setViewingAsUser(null);
    navigate('/team');
  }, [navigate]);

  const startSimulatingRole = useCallback((role: SimulatedRole) => {
    setSimulatedRole(role);
  }, []);

  const stopSimulatingRole = useCallback(() => {
    setSimulatedRole(null);
  }, []);

  return (
    <ViewAsContext.Provider
      value={{
        viewingAsUser,
        isViewingAs,
        isReadOnlyMode,
        startViewingAs,
        stopViewingAs,
        simulatedRole,
        isSimulatingRole,
        startSimulatingRole,
        stopSimulatingRole,
      }}
    >
      {children}
    </ViewAsContext.Provider>
  );
}

export function useViewAs() {
  const context = useContext(ViewAsContext);
  if (context === undefined) {
    throw new Error('useViewAs must be used within a ViewAsProvider');
  }
  return context;
}
