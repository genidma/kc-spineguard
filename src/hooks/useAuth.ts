import { useState, useEffect } from 'react';
import { 
  User, 
  onAuthStateChanged, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut,
  updatePassword,
  sendPasswordResetEmail
} from 'firebase/auth';
import { auth } from '../firebase/index';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const login = async (email: string, pass: string) => {
    setError(null);
    try {
      await signInWithEmailAndPassword(auth, email, pass);
    } catch (err: any) {
      setError(err.message || 'Failed to login');
      throw err;
    }
  };

  const signup = async (email: string, pass: string) => {
    setError(null);
    try {
      await createUserWithEmailAndPassword(auth, email, pass);
    } catch (err: any) {
      setError(err.message || 'Failed to sign up');
      throw err;
    }
  };

  const logout = async () => {
    setError(null);
    try {
      const current = auth.currentUser;
      if (current) {
        try {
          const { logoutMfaSession, clearLocalMfaState } = await import('../lib/mfaService');
          await logoutMfaSession(current);
          clearLocalMfaState(current.uid, { clearAuthTime: true });
        } catch {
          // best effort; still sign out locally
        }
      } else {
        try {
          const { clearLocalMfaState } = await import('../lib/mfaService');
          clearLocalMfaState(undefined, { clearAuthTime: true });
        } catch {}
      }
      await signOut(auth);
    } catch (err: any) {
      setError(err.message || 'Failed to sign out');
    }
  };

  const changePassword = async (newPass: string) => {
    setError(null);
    if (!auth.currentUser) throw new Error('No user is currently logged in');
    try {
      await updatePassword(auth.currentUser, newPass);
    } catch (err: any) {
      setError(err.message || 'Failed to update password');
      throw err;
    }
  };

  const sendPasswordReset = async (email: string) => {
    setError(null);
    try {
      await sendPasswordResetEmail(auth, email);
    } catch (err: any) {
      setError(err.message || 'Failed to send password reset email');
      throw err;
    }
  };

  return { user, loading, error, setError, login, signup, logout, changePassword, sendPasswordReset };
}
