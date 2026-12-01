import { createContext, ReactNode, useContext, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  apiGetMe,
  apiLogout,
  apiSignIn,
  apiSignUp,
  AuthUser,
  configureAuthenticationFailureHandler,
} from "@/lib/api";

export const ME_QUERY_KEY = ["me"] as const;

export function useMe() {
  return useQuery<AuthUser | null>({
    queryKey: ME_QUERY_KEY,
    queryFn: apiGetMe,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
}

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  signUp: (name: string, email: string, password: string) => Promise<{ error: Error | null }>;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useMe();

  useEffect(() => {
    configureAuthenticationFailureHandler(() => {
      queryClient.clear();
      const next = `${window.location.pathname}${window.location.search}`;
      if (window.location.pathname !== "/auth") {
        window.location.assign(`/auth?next=${encodeURIComponent(next)}`);
      }
    });
    return () => configureAuthenticationFailureHandler(null);
  }, [queryClient]);

  const setAuthenticatedUser = (user: AuthUser) => {
    queryClient.setQueryData(ME_QUERY_KEY, user);
  };

  const signUp = async (name: string, email: string, password: string) => {
    try {
      const response = await apiSignUp(name, email, password);
      setAuthenticatedUser(response.user);
      return { error: null };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error("Sign up failed") };
    }
  };

  const signIn = async (email: string, password: string) => {
    try {
      const response = await apiSignIn(email, password);
      setAuthenticatedUser(response.user);
      return { error: null };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error("Sign in failed") };
    }
  };

  const signOut = async () => {
    await apiLogout();
    queryClient.clear();
    queryClient.setQueryData(ME_QUERY_KEY, null);
  };

  return (
    <AuthContext.Provider
      value={{
        user: me.data ?? null,
        isLoading: me.isLoading,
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
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
