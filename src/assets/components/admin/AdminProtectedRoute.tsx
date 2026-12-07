import React, { useState, useEffect } from 'react';
import type { ReactNode } from 'react'; // Use type-only import
import {onIdTokenChanged} from 'firebase/auth';
import type {IdTokenResult, User} from 'firebase/auth';
import { Navigate, useLocation } from 'react-router-dom';
import { auth } from '../../../firebase'

interface AdminProtectedRouteProps {
  children: ReactNode;
}

const AdminProtectedRoute: React.FC<AdminProtectedRouteProps> = ({ children }) => {
  const location = useLocation();
  const [idToken, setIdToken] = useState<IdTokenResult | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user: User | null) => {
      setIdToken(await user?.getIdTokenResult());
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  if (loading) {
    return (
      <div className="d-flex justify-content-center align-items-center min-vh-100">
        <p className="text-muted">Loading...</p>
      </div>
    );
  }
  
  return idToken?.claims.admin === true ? <>{children}</> : <Navigate to="/login" replace state={{ from: location, message: "Admin privilege required, please sign in" }}/>;
};

export default AdminProtectedRoute;