import React, { useState, useEffect } from 'react';
import type { ReactNode } from 'react'; // Use type-only import
import {onIdTokenChanged, signOut} from 'firebase/auth';
import type {IdTokenResult, User} from 'firebase/auth';
import { Navigate} from 'react-router-dom';
import { auth } from '../../../firebase'
import { isSessionExpired, SESSION_EXPIRED_MESSAGE } from '../../auth/sessionExpiry'

interface AdminProtectedRouteProps {
  children: ReactNode;
}

const AdminProtectedRoute: React.FC<AdminProtectedRouteProps> = ({ children }) => {
  const [idToken, setIdToken] = useState<IdTokenResult | undefined>(undefined);
  const [loading, setLoading] = useState<boolean>(true);
  const [expired, setExpired] = useState<boolean>(false);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user: User | null) => {
      if (user && await isSessionExpired(user)) {
        setExpired(true);
        await signOut(auth); // fires this listener again with null
        return;
      }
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
  
  return idToken?.claims.admin === true ? <>{children}</> : <Navigate to="/login?redirect=admin" replace state={{message: expired ? SESSION_EXPIRED_MESSAGE : "Admin privilege required, please sign in" }}/>;
};

export default AdminProtectedRoute;