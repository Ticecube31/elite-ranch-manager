import { Toaster } from "@/components/ui/toaster"
import { Toaster as SonnerToaster } from 'sonner'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense, useEffect } from 'react';

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return null;
}

// Each screen fades in quickly. The old screen leaves at once (no exit animation to wait for).
function RouteTransition({ children }) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="route-enter">
      <Suspense fallback={<PageLoading />}>{children}</Suspense>
    </div>
  );
}
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';

import AppLayout from '@/components/layout/AppLayout';
import { ThemeProvider } from '@/lib/ThemeContext';
import Home from '@/pages/Home';

// Every screen but Home loads on first use, so the app opens without parsing code for maps,
// charts, PDFs and spreadsheets. Once the app is idle all of them are loaded in the background,
// so moving between tabs never waits, and the offline copy holds every screen.
const pages = {
  // Preloaded in this order: the tabs first, the large Calving screen (charts, PDF) after them.
  HerdManagement: () => import('@/pages/HerdManagement'),
  CalfSortingDashboard: () => import('@/pages/CalfSortingDashboard'),
  PastureManagement: () => import('@/pages/PastureManagement'),
  PregChecking: () => import('@/pages/PregChecking'),
  FastSortingInputScreen: () => import('@/pages/FastSortingInputScreen'),
  PreSessionSetup: () => import('@/pages/PreSessionSetup'),
  PastureDetail: () => import('@/pages/PastureDetail'),
  CalvingSeason: () => import('@/pages/CalvingSeason.jsx'),
  PregResults: () => import('@/pages/PregResults'),
  HerdFamilyTree: () => import('@/pages/HerdFamilyTree'),
  SortedAnimalsTable: () => import('@/pages/SortedAnimalsTable'),
  Settings: () => import('@/pages/Settings'),
  AIAssistant: () => import('@/pages/AIAssistant'),
};
const CalvingSeason = lazy(pages.CalvingSeason);
const CalfSortingDashboard = lazy(pages.CalfSortingDashboard);
const PreSessionSetup = lazy(pages.PreSessionSetup);
const FastSortingInputScreen = lazy(pages.FastSortingInputScreen);
const PastureManagement = lazy(pages.PastureManagement);
const PastureDetail = lazy(pages.PastureDetail);
const Settings = lazy(pages.Settings);
const AIAssistant = lazy(pages.AIAssistant);
const PregChecking = lazy(pages.PregChecking);
const PregResults = lazy(pages.PregResults);
const HerdManagement = lazy(pages.HerdManagement);
const HerdFamilyTree = lazy(pages.HerdFamilyTree);
const SortedAnimalsTable = lazy(pages.SortedAnimalsTable);

function usePreloadPages() {
  useEffect(() => {
    const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
    const handle = idle(() => {
      // One at a time, so a tap during preloading is not held up.
      Object.values(pages).reduce((chain, load) => chain.then(() => load().catch(() => {})), Promise.resolve());
    }, { timeout: 4000 });
    return () => (window.cancelIdleCallback ? window.cancelIdleCallback(handle) : clearTimeout(handle));
  }, []);
}

// Shown only if a screen is opened before its code has loaded.
function PageLoading() {
  return (
    <div className="flex justify-center py-16">
      <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
    </div>
  );
}

// Toasts appear just under the header (which already clears the iPhone status bar).
const TOAST_OFFSET = { top: 'calc(var(--app-header-h) + 8px)' };

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();
  usePreloadPages();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-xl bg-primary flex items-center justify-center">
            <span className="text-primary-foreground font-heading font-bold text-lg">ER</span>
          </div>
          <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin"></div>
        </div>
      </div>
    );
  }

  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      navigateToLogin();
      return null;
    }
  }

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<RouteTransition><Home /></RouteTransition>} />
        <Route path="/calving/*" element={<RouteTransition><CalvingSeason /></RouteTransition>} />
        <Route path="/sorting" element={<RouteTransition><CalfSortingDashboard /></RouteTransition>} />
        <Route path="/sorting/setup" element={<RouteTransition><PreSessionSetup /></RouteTransition>} />
        <Route path="/sorting/:sessionId" element={<RouteTransition><FastSortingInputScreen /></RouteTransition>} />
        <Route path="/sorting/:sessionId/log" element={<RouteTransition><SortedAnimalsTable /></RouteTransition>} />
        <Route path="/pastures" element={<RouteTransition><PastureManagement /></RouteTransition>} />
        <Route path="/pastures/:id" element={<RouteTransition><PastureDetail /></RouteTransition>} />
        <Route path="/settings" element={<RouteTransition><Settings /></RouteTransition>} />
        <Route path="/ai-assistant" element={<RouteTransition><AIAssistant /></RouteTransition>} />
        <Route path="/preg-checking" element={<RouteTransition><PregChecking /></RouteTransition>} />
        <Route path="/preg-checking/results" element={<RouteTransition><PregResults /></RouteTransition>} />
        <Route path="/herd/*" element={<RouteTransition><HerdManagement /></RouteTransition>} />
        <Route path="/family-tree" element={<RouteTransition><HerdFamilyTree /></RouteTransition>} />
      </Route>
      <Route path="*" element={<PageNotFound />} />
    </Routes>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ThemeProvider>
            <ScrollToTop />
            <AuthenticatedApp />
          </ThemeProvider>
        </Router>
        <Toaster />
        <SonnerToaster position="top-center" offset={TOAST_OFFSET} mobileOffset={TOAST_OFFSET} richColors closeButton />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App
