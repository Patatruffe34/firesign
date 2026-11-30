import { lazy, Suspense, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./lib/auth";
import { useAuth } from "./lib/useAuth";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";

const NewDocument = lazy(() => import("./pages/NewDocument"));
const Editor = lazy(() => import("./pages/Editor"));
const Sign = lazy(() => import("./pages/Sign"));
const DocumentDetail = lazy(() => import("./pages/DocumentDetail"));

function OwnerOnly({ children }: { children: ReactNode }) {
  const { user, isOwner, loading } = useAuth();
  if (loading) return null;
  return user && isOwner ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={null}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/s/:docId" element={<Sign />} />
            <Route path="/" element={<OwnerOnly><Dashboard /></OwnerOnly>} />
            <Route path="/new" element={<OwnerOnly><NewDocument /></OwnerOnly>} />
            <Route path="/edit/:docId" element={<OwnerOnly><Editor /></OwnerOnly>} />
            <Route path="/doc/:docId" element={<OwnerOnly><DocumentDetail /></OwnerOnly>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
