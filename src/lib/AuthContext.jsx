import { queryClientInstance } from '@/lib/query-client';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ethraRuntime } from '@/platform/runtime';
import { hasPermission as checkPermission } from '@/modules/administration/config/permissionCatalog';
import { personaByCode, personaForProfile } from '@/modules/administration/config/personaConfig';
import {
  bootstrapSingleSession,
  isSessionInvalidationError,
  revokeSingleSession,
  validateSingleSession,
} from '@/modules/administration/services/sessionService';
import { resetSingleSessionGuard } from '@/platform/session/singleSessionGuard';
import { isPersonaSwitching } from '@/platform/session/personaSwitch';

const AuthContext = createContext(/** @type {any} */ (null));
const EXPERIENCE_STORAGE_KEY = 'ethra_admin_experience_persona';
const SESSION_HEARTBEAT_MS = 20000;

const withTimeout = (promise, ms = 12000) =>
  Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Tempo limite excedido ao carregar a sessão.')), ms),
    ),
  ]);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const lastAuthenticatedUserId = useRef('');
  const forcedExitRef = useRef(false);
  const sessionValidationRef = useRef(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState(true);
  const [isLoadingPublicSettings, setIsLoadingPublicSettings] = useState(true);
  const [authError, setAuthError] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [appPublicSettings, setAppPublicSettings] = useState(null);
  const [accessProfile, setAccessProfile] = useState(null);
  const [userUnits, setUserUnits] = useState([]);
  const [permissions, setPermissions] = useState([]);
  const [isLoadingAccess, setIsLoadingAccess] = useState(true);
  const [accessReady, setAccessReady] = useState(false);
  const [sessionReady, setSessionReady] = useState(false);
  const [experiencePersonaCode, setExperiencePersonaCode] = useState(() => {
    try {
      return sessionStorage.getItem(EXPERIENCE_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const clearAccess = useCallback(() => {
    queryClientInstance.clear();
    setAccessProfile(null);
    setUserUnits([]);
    setPermissions([]);
    setAccessReady(false);
    setIsLoadingAccess(false);
  }, []);

  const clearClientSessionContext = useCallback(() => {
    queryClientInstance.clear();
    resetSingleSessionGuard();
    for (const key of ['ethra_unit', 'ethra_unit_mode', 'ethra_unit_owner']) {
      try {
        localStorage.removeItem(key);
      } catch {}
    }
    try {
      sessionStorage.removeItem(EXPERIENCE_STORAGE_KEY);
    } catch {}
    setExperiencePersonaCode('');
    setSessionReady(false);
    clearAccess();
  }, [clearAccess]);

  const forceSessionExit = useCallback(
    (code = 'ETHRA_SESSION_INACTIVE', message = '') => {
      // A demo persona switch replaces the session on purpose and reloads the page; a stale
      // request from the old page must not log out the session that was just opened.
      if (forcedExitRef.current || isPersonaSwitching()) return;
      forcedExitRef.current = true;
      clearClientSessionContext();
      setUser(null);
      setIsAuthenticated(false);
      setAuthError({
        type: code === 'ETHRA_SESSION_REPLACED' ? 'session_replaced' : 'session_inactive',
        message:
          message ||
          (code === 'ETHRA_SESSION_REPLACED'
            ? 'Sua sessão foi encerrada porque sua conta foi acessada em outro dispositivo.'
            : 'Sua sessão não está mais ativa. Entre novamente.'),
      });

      if (typeof window !== 'undefined') {
        const reason = code === 'ETHRA_SESSION_REPLACED' ? 'session_replaced' : 'session_inactive';
        const target = new URL('/login', window.location.origin);
        target.searchParams.set('reason', reason);
        ethraRuntime.auth.logout(target.toString());
      }
    },
    [clearClientSessionContext],
  );

  const loadUserAccess = useCallback(async (currentUser) => {
    setIsLoadingAccess(true);
    try {
      if (currentUser?.role === 'admin') {
        setAccessProfile({ name: 'Superadmin ETHRA', permissions: ['*'] });
        setUserUnits([]);
        setPermissions(['*']);
        setAccessReady(true);
        return;
      }

      const [profiles, links] = await Promise.all([
        currentUser?.access_profile_id
          ? ethraRuntime.entities.AccessProfile.filter({ id: currentUser.access_profile_id })
          : Promise.resolve([]),
        currentUser?.id
          ? ethraRuntime.entities.UserUnit.filter({ user_id: currentUser.id, status: 'active' })
          : Promise.resolve([]),
      ]);
      const profile = profiles[0] || null;
      const profilePermissions = Array.isArray(profile?.permissions) ? profile.permissions : [];
      setAccessProfile(profile);
      setUserUnits(links);
      setPermissions(profilePermissions);
      setAccessReady(
        Boolean(
          currentUser?.status !== 'inactive' &&
            currentUser?.organization_id &&
            profile &&
            links.length,
        ),
      );
    } catch {
      setAccessProfile(null);
      setUserUnits([]);
      setPermissions([]);
      setAccessReady(false);
    } finally {
      setIsLoadingAccess(false);
    }
  }, []);

  const checkUserAuth = useCallback(async () => {
    setIsLoadingAuth(true);
    try {
      const authenticated = await withTimeout(ethraRuntime.auth.isAuthenticated());
      if (!authenticated) {
        setUser(null);
        setIsAuthenticated(false);
        setSessionReady(false);
        clearAccess();
        return;
      }

      const currentUser = await withTimeout(ethraRuntime.auth.me());
      await withTimeout(bootstrapSingleSession());

      if (lastAuthenticatedUserId.current && lastAuthenticatedUserId.current !== currentUser?.id)
        queryClientInstance.clear();

      lastAuthenticatedUserId.current = currentUser?.id || '';
      forcedExitRef.current = false;
      resetSingleSessionGuard();
      setUser(currentUser);
      setIsAuthenticated(true);
      setSessionReady(true);
      setAuthError(null);
      await withTimeout(loadUserAccess(currentUser));
    } catch (error) {
      if (isSessionInvalidationError(error)) {
        forceSessionExit(error.code, error.message);
        return;
      }

      setUser(null);
      setIsAuthenticated(false);
      setSessionReady(false);
      clearAccess();
      if (error.status !== 401 && error.status !== 403) {
        setAuthError({
          type: 'session_error',
          message: error.message || 'Não foi possível carregar a sessão.',
        });
      }
    } finally {
      setAuthChecked(true);
      setIsLoadingAuth(false);
    }
  }, [clearAccess, forceSessionExit, loadUserAccess]);

  const checkAppState = useCallback(async () => {
    setIsLoadingPublicSettings(true);
    setAuthError(null);
    try {
      const settings = await withTimeout(ethraRuntime.app.getPublicSettings());
      setAppPublicSettings(settings);
    } catch (error) {
      const reason = error.data?.extra_data?.reason;
      if (reason === 'user_not_registered') {
        setAuthError({ type: reason, message: 'Usuário não cadastrado neste aplicativo.' });
      }
      setAppPublicSettings(null);
    } finally {
      setIsLoadingPublicSettings(false);
    }
    await checkUserAuth();
  }, [checkUserAuth]);

  useEffect(() => {
    checkAppState();
  }, [checkAppState]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onSessionInvalidated = (event) => {
      const detail = event?.detail || {};
      forceSessionExit(
        detail.code || 'ETHRA_SESSION_INACTIVE',
        detail.message || 'Sua sessão não está mais ativa. Entre novamente.',
      );
    };
    window.addEventListener('ethra:session-invalidated', onSessionInvalidated);
    return () => window.removeEventListener('ethra:session-invalidated', onSessionInvalidated);
  }, [forceSessionExit]);

  useEffect(() => {
    if (!isAuthenticated || !sessionReady || !user?.id || typeof window === 'undefined')
      return undefined;

    let mounted = true;
    const verify = () => {
      if (!mounted || sessionValidationRef.current) return sessionValidationRef.current;
      sessionValidationRef.current = validateSingleSession()
        .catch((error) => {
          if (mounted && isSessionInvalidationError(error))
            forceSessionExit(error.code, error.message);
        })
        .finally(() => {
          sessionValidationRef.current = null;
        });
      return sessionValidationRef.current;
    };

    const interval = window.setInterval(verify, SESSION_HEARTBEAT_MS);
    const onFocus = () => verify();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') verify();
    };
    const onStorage = (event) => {
      if (event.key === 'base44_access_token' || event.key === 'token') verify();
    };

    window.addEventListener('focus', onFocus);
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      mounted = false;
      window.clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      sessionValidationRef.current = null;
    };
  }, [forceSessionExit, isAuthenticated, sessionReady, user?.id]);

  const institutionalLoginUrl = () => `${window.location.origin}/login`;
  const simulatedPersona = user?.role === 'admin' ? personaByCode(experiencePersonaCode) : null;
  const profilePersona = !simulatedPersona ? personaForProfile(accessProfile) : null;
  const experiencePersona = simulatedPersona || profilePersona;
  const isExperienceSimulation = Boolean(simulatedPersona);
  const effectivePermissions = simulatedPersona?.permissions || permissions;
  const effectiveIsAdmin = user?.role === 'admin' && !simulatedPersona;

  const setExperiencePersona = (code = '') => {
    if (user?.role !== 'admin') return;
    const persona = personaByCode(code);
    const next = persona ? persona.code : '';
    setExperiencePersonaCode(next);
    try {
      if (next) sessionStorage.setItem(EXPERIENCE_STORAGE_KEY, next);
      else sessionStorage.removeItem(EXPERIENCE_STORAGE_KEY);
    } catch {
      // Session storage is optional for the visual simulation.
    }
  };

  const clearExperiencePersona = () => setExperiencePersona('');

  const logout = async (shouldRedirect = true) => {
    if (!forcedExitRef.current && sessionReady) {
      try {
        await withTimeout(revokeSingleSession(), 5000);
      } catch {
        // Logout local must continue even when the audit/session gateway is unavailable.
      }
    }

    clearClientSessionContext();
    setUser(null);
    setIsAuthenticated(false);
    clearExperiencePersona();
    return ethraRuntime.auth.logout(shouldRedirect ? institutionalLoginUrl() : undefined);
  };

  const navigateToLogin = () => {
    window.location.assign('/login');
  };

  const hasPermission = (permission) =>
    effectiveIsAdmin || checkPermission(effectivePermissions, permission);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isLoadingAuth,
        isLoadingPublicSettings,
        isLoadingAccess,
        accessReady,
        authError,
        appPublicSettings,
        authChecked,
        accessProfile,
        userUnits,
        permissions,
        effectivePermissions,
        effectiveIsAdmin,
        experiencePersona,
        isExperienceSimulation,
        sessionReady,
        setExperiencePersona,
        clearExperiencePersona,
        hasPermission,
        logout,
        navigateToLogin,
        checkUserAuth,
        checkAppState,
        loadUserAccess,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
