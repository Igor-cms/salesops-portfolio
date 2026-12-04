import { createContext, useContext, useEffect, useRef, useState, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useViewAs, ViewAsUser } from './ViewAsContext';

type AppRole = Database['public']['Enums']['app_role'];

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: {
    id: string;
    email: string;
    full_name: string | null;
    avatar_url: string | null;
    is_approved: boolean;
  } | null;
  roles: AppRole[];
  isOwner: boolean;
  isDeveloper: boolean;
  isManager: boolean;
  isSalesRep: boolean;
  isClient: boolean;
  isApproved: boolean;
  canManageCheckins: boolean;
  canManageCommissions: boolean;
  isLoading: boolean;
  // ViewAs - effective values (may be overridden when viewing as another user)
  effectiveUserId: string | null;
  effectiveProfile: {
    id: string;
    email: string;
    full_name: string | null;
  } | null;
  effectiveRoles: AppRole[];
  effectiveIsManager: boolean;
  effectiveIsSalesRep: boolean;
  effectiveIsOwner: boolean;
  effectiveIsDeveloper: boolean;
  effectiveIsApproved: boolean;
  effectiveCanManageCheckins: boolean;
  effectiveCanManageCommissions: boolean;
  isReadOnlyMode: boolean;
  signUp: (email: string, password: string, fullName: string, phone?: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<AuthContextType['profile']>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const authLoadIdRef = useRef(0);
  const currentUserIdRef = useRef<string | null>(null);

  // ViewAsProvider always wraps AuthProvider, so this is safe
  const { viewingAsUser, isViewingAs, isReadOnlyMode, simulatedRole } = useViewAs();


  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        const newUserId = session?.user?.id ?? null;
        const prevUserId = currentUserIdRef.current;

        // Always keep session/user fresh so tokens stay valid for Supabase calls.
        setSession(session);
        setUser(session?.user ?? null);

        // Only refetch profile/roles when the user identity actually changes.
        // TOKEN_REFRESHED (fired when the tab regains focus) and USER_UPDATED
        // must NOT toggle isLoading — doing so would make ProtectedRoute
        // unmount the route tree and wipe modal/form state.
        if (newUserId === prevUserId) return;

        const loadId = ++authLoadIdRef.current;
        currentUserIdRef.current = newUserId;

        if (newUserId) {
          setIsLoading(true);
          // Defer data fetching with setTimeout to prevent deadlock
          setTimeout(() => {
            fetchUserData(newUserId, loadId);
          }, 0);
        } else {
          setProfile(null);
          setRoles([]);
          setIsLoading(false);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      const newUserId = session?.user?.id ?? null;
      if (newUserId === currentUserIdRef.current) return;

      const loadId = ++authLoadIdRef.current;
      currentUserIdRef.current = newUserId;
      setSession(session);
      setUser(session?.user ?? null);
      if (newUserId) {
        setIsLoading(true);
        fetchUserData(newUserId, loadId);
      } else {
        setIsLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const clearAuthState = () => {
    setSession(null);
    setUser(null);
    setProfile(null);
    setRoles([]);
  };

  const performSafeSignOut = async () => {
    try {
      const { error } = await supabase.auth.signOut({ scope: 'global' });
      if (error) {
        // Any auth error (400 AuthSessionMissing, 403 session not found, etc.)
        // Fall back to local sign out to clear browser storage
        try {
          await supabase.auth.signOut({ scope: 'local' });
        } catch {
          // Ignore - we'll clear state anyway
        }
      }
    } catch {
      // Network or unexpected error - attempt local cleanup
      try {
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        // Ignore
      }
    } finally {
      clearAuthState();
    }
  };

  const fetchUserData = async (userId: string, loadId = authLoadIdRef.current) => {
    // Keep auth loading until profile/roles are hydrated. Otherwise the route guards
    // can briefly see an authenticated-but-unapproved user and bounce to approval.
    setIsLoading(true);
    try {
      // Fetch profile + roles in parallel
      const [profileResult, rolesResult] = await Promise.all([
        supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle(),
        supabase
          .from('user_roles')
          .select('role')
          .eq('user_id', userId),
      ]);

      const profileData = profileResult.data;
      const rolesData = rolesResult.data;

      if (loadId !== authLoadIdRef.current) return;

      if (profileData) {
        // Normalize is_active (DB column is text, can hold 'true'/'false'/null/etc.)
        const activeRaw = profileData.is_active;
        const activeNorm = activeRaw === false || activeRaw === null || activeRaw === undefined
          ? (activeRaw === false ? 'false' : 'true') // null/undefined => treat as active (default)
          : String(activeRaw).toLowerCase().trim();
        const isInactive = activeNorm === 'false' || activeNorm === '0' || activeNorm === 'no';
        if (isInactive) {
          // Signal explicit deactivation to Auth.tsx instead of silent signOut
          try {
            sessionStorage.setItem('auth:deactivated', '1');
          } catch {
            // Storage can be unavailable in restricted browser contexts.
          }
          await performSafeSignOut();
          return;
        }

        setProfile({
          id: profileData.id,
          email: profileData.email,
          full_name: profileData.full_name,
          avatar_url: profileData.avatar_url,
          is_approved: profileData.is_approved ?? false,
        });
      } else {
        // No profile yet — don't block. Use minimal placeholder from auth user.
        const { data: authUser } = await supabase.auth.getUser();
        if (authUser?.user) {
          const fullName = authUser.user.user_metadata?.full_name;
          setProfile({
            id: authUser.user.id,
            email: authUser.user.email || '',
            full_name: typeof fullName === 'string' && fullName ? fullName : null,
            avatar_url: null,
            is_approved: false,
          });
        }
      }

      if (rolesData) {
        setRoles(rolesData.map(r => r.role));
      }
    } catch (error) {
      console.error('Error fetching user data:', error);
    } finally {
      if (loadId === authLoadIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  const signUp = async (email: string, password: string, fullName: string, phone?: string) => {
    const redirectUrl = `${window.location.origin}/`;

    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl,
        data: {
          full_name: fullName,
          // Opcional. O trigger handle_new_user copia para profiles.phone,
          // tratando string vazia como ausente.
          phone: phone?.trim() || null,
        },
      },
    });

    return { error: error as Error | null };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    return { error: error as Error | null };
  };

  const signOut = async () => {
    await performSafeSignOut();
  };

  const isOwner = roles.includes('owner' as AppRole);
  const isDeveloper = roles.includes('developer' as AppRole);
  const isManager = roles.includes('manager') || isOwner || isDeveloper;
  const isSalesRep = roles.includes('sales_rep');
  // Cliente externo (roasteria) — só enxerga o Painel da Conta.
  const isClient = roles.includes('client' as AppRole);
  const isLocalDev = window.location.hostname === 'localhost';
  // More permissive: authenticated users with a role OR explicit approval are considered approved.
  // Avoids locking users out when profile row is missing or not yet hydrated.
  const isApproved = isLocalDev
    ? (user !== null)
    : (profile?.is_approved ?? false) || roles.length > 0;
  
  const canManageCheckins = isOwner || isDeveloper;
  const canManageCommissions = isOwner || isDeveloper;

  // Effective values - when viewing as another user, these reflect the viewed user
  // When simulating a role, override permission flags but keep userId/profile as-is
  const effectiveUserId = isViewingAs && viewingAsUser ? viewingAsUser.id : user?.id ?? null;
  const effectiveProfile = isViewingAs && viewingAsUser 
    ? { id: viewingAsUser.id, email: viewingAsUser.email, full_name: viewingAsUser.full_name }
    : profile 
      ? { id: profile.id, email: profile.email, full_name: profile.full_name }
      : null;
  
  // Role simulation logic
  const effectiveRoles: AppRole[] = simulatedRole 
    ? [simulatedRole as AppRole]
    : isViewingAs && viewingAsUser 
      ? viewingAsUser.roles as AppRole[]
      : roles;

  const simulatedIsOwner = simulatedRole === 'owner';
  const simulatedIsDeveloper = simulatedRole === 'developer';
  const simulatedIsManager = simulatedRole === 'manager' || simulatedIsOwner || simulatedIsDeveloper;
  const simulatedIsSalesRep = simulatedRole === 'sales_rep';

  const effectiveIsManager = simulatedRole
    ? simulatedIsManager
    : isViewingAs && viewingAsUser 
      ? viewingAsUser.roles.includes('manager') || viewingAsUser.roles.includes('owner') || viewingAsUser.roles.includes('developer')
      : isManager;
  const effectiveIsSalesRep = simulatedRole
    ? simulatedIsSalesRep
    : isViewingAs && viewingAsUser 
      ? viewingAsUser.roles.includes('sales_rep')
      : isSalesRep;
  const effectiveIsOwner = simulatedRole
    ? simulatedIsOwner
    : isViewingAs ? false : isOwner;
  const effectiveIsDeveloper = simulatedRole
    ? simulatedIsDeveloper
    : isViewingAs ? false : isDeveloper;
  const effectiveIsApproved = isViewingAs && viewingAsUser ? true : isApproved;
  const effectiveCanManageCheckins = simulatedRole
    ? simulatedIsOwner
    : isViewingAs ? false : canManageCheckins;
  const effectiveCanManageCommissions = simulatedRole
    ? simulatedIsOwner
    : isViewingAs ? false : canManageCommissions;

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        roles,
        isOwner,
        isDeveloper,
        isManager,
        isSalesRep,
        isClient,
        isApproved,
        canManageCheckins,
        canManageCommissions,
        isLoading,
        // Effective values for ViewAs
        effectiveUserId,
        effectiveProfile,
        effectiveRoles,
        effectiveIsManager,
        effectiveIsSalesRep,
        effectiveIsOwner,
        effectiveIsDeveloper,
        effectiveIsApproved,
        effectiveCanManageCheckins,
        effectiveCanManageCommissions,
        isReadOnlyMode,
        signUp,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
