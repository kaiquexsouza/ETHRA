import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { rememberInternalLocation } from '@/lib/internalNavigation';

export default function InternalNavigationTracker() {
  const location = useLocation();
  useEffect(() => {
    rememberInternalLocation(location);
  }, [location.pathname, location.search, location.hash]);
  return null;
}
