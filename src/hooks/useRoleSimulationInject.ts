import { useMemo } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useViewAs } from '@/contexts/ViewAsContext';

interface InjectableProfile {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url?: string | null;
}

/**
 * Hook que injeta o usuário atual em listas filtradas por role
 * quando ele está simulando uma role via Role Switcher.
 * 
 * Exemplo: developer simulando sales_rep aparece na lista de representantes.
 */
export function useRoleSimulationInject<T extends InjectableProfile>(
  users: T[],
  eligibleRoles: string[]
): T[] {
  const { user, profile } = useAuth();
  const { simulatedRole, isSimulatingRole } = useViewAs();

  return useMemo(() => {
    // Não injeta se não há simulação ativa
    if (!isSimulatingRole || !simulatedRole || !user || !profile) {
      return users;
    }

    // Não injeta se a role simulada não é elegível para esta lista
    if (!eligibleRoles.includes(simulatedRole)) {
      return users;
    }

    // Não injeta se o usuário já está na lista
    if (users.some(u => u.id === user.id)) {
      return users;
    }

    // Injeta o perfil do usuário atual
    const injectedUser = {
      id: profile.id,
      full_name: profile.full_name,
      email: profile.email,
      avatar_url: profile.avatar_url,
    } as T;

    return [injectedUser, ...users];
  }, [users, isSimulatingRole, simulatedRole, user, profile, eligibleRoles]);
}
