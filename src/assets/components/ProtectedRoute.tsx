import React, { useState, useEffect } from 'react';
import type { ReactNode } from 'react'; // Use type-only import
import { onIdTokenChanged, signOut } from 'firebase/auth';
import type {User} from 'firebase/auth';
import { Navigate} from 'react-router-dom';
import { auth } from '../../firebase'
import { sessionProblem } from '../auth/sessionExpiry'

interface ProtectedRouteProps {
  children: ReactNode;
}

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [signOutMessage, setSignOutMessage] = useState<string | null>(null);

  useEffect(() => {
    // onIdTokenChanged also fires on the hourly token refresh, so an open tab gets checked too.
    const unsubscribe = onIdTokenChanged(auth, async (user: User | null) => {
      const problem = user && await sessionProblem(user);
      if (problem) {
        setSignOutMessage(problem);
        await signOut(auth); // fires this listener again with null
        return;
      }
      setUser(user);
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
  
  return user ? <>{children}</> : <Navigate to="/login?redirect=dashboard" state={signOutMessage ? { message: signOutMessage } : undefined}/>;
};

export default ProtectedRoute;