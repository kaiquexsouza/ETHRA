import React from 'react';
import { actor } from './mock-api.js';
export const useAuth = () => ({
  user: actor,
  permissions: ['*'],
  hasPermission: () => true,
  logout: () => {},
  isAuthenticated: true,
  accessReady: true,
});
export const AuthProvider = ({ children }) => <>{children}</>;
