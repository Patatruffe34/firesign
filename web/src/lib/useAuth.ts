import { createContext, useContext } from "react";
import type { User } from "firebase/auth";

export interface AuthState { user: User | null; isOwner: boolean; loading: boolean }
export const AuthContext = createContext<AuthState>({ user: null, isOwner: false, loading: true });
export const useAuth = () => useContext(AuthContext);
