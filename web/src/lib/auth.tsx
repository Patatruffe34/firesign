import { useEffect, useState, type ReactNode } from "react";
import { onIdTokenChanged } from "firebase/auth";
import { auth } from "./firebase";
import { AuthContext, type AuthState } from "./useAuth";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ user: null, isOwner: false, loading: true });
  useEffect(() => onIdTokenChanged(auth, async (user) => {
    const isOwner = user ? (await user.getIdTokenResult()).claims.owner === true : false;
    setState({ user, isOwner, loading: false });
  }), []);
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}
