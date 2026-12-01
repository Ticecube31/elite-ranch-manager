import React, { useEffect, useState, createContext } from 'react';
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Baby, ArrowLeftRight, TreePine, Rows3, Moon, Sun, Settings, LogOut, LogIn } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';
import { base44 } from '@/api/base44Client';
import { useTheme } from '@/lib/ThemeContext';
import AISearchBar from '@/components/layout/AISearchBar';
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { saveTabPath, getTabPath } from '@/lib/tabHistory';

// Lets the Calving and Herd pages hand their in-page assistant to the header search bar
export const CalvingAIContext = createContext({ openCalvingAI: null, setOpenCalvingAI: () => {} });

// Five tabs. Preg Check and the family tree live under Herd.
const TABS = [
  { path: '/',         icon: Home,           label: 'Home',     match: (p) => p === '/' },
  { path: '/calving',  icon: Baby,           label: 'Calving',  match: (p) => p.startsWith('/calving') },
  { path: '/sorting',  icon: ArrowLeftRight, label: 'Sorting',  match: (p) => p.startsWith('/sorting') },
  { path: '/pastures', icon: TreePine,       label: 'Pastures', match: (p) => p.startsWith('/pastures') },
  { path: '/herd',     icon: Rows3,          label: 'Herd',     match: (p) => ['/herd', '/preg-checking', '/family-tree'].some((root) => p.startsWith(root)) },
];

export default function AppLayout() {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, setMode } = useTheme();
  const isDark = mode === 'dark';
  const [user, setUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [openCalvingAI, setOpenCalvingAI] = useState(null); // registered by the Calving page
  const [openHerdAI, setOpenHerdAI] = useState(null); // registered by the Herd page

  // Shares the ['ranch-settings'] cache with the Settings page, so a saved name or logo shows here immediately.
  const { data: settingsList = [] } = useQuery({
    queryKey: ['ranch-settings'],
    queryFn: () => base44.entities.RanchSettings.list(),
    staleTime: 5 * 60 * 1000,
  });
  const ranchName = settingsList[0]?.ranch_name || 'Elite Ranch Manager';
  const logoUrl = settingsList[0]?.logo_url || '';

  useEffect(() => {
    base44.auth.me().then(setUser).catch(() => {}).finally(() => setAuthChecked(true));
  }, []);

  // Remember where the user was inside each tab
  useEffect(() => { saveTabPath(location.pathname); }, [location.pathname]);

  const goToTab = (tab) => {
    // Tapping the tab you are on returns to its first screen; otherwise pick up where you left off
    navigate(tab.match(location.pathname) ? tab.path : getTabPath(tab.path));
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">

      <header className="sticky top-0 z-50 safe-top border-b border-border bg-card/95 backdrop-blur">
        <div className="flex items-center gap-3 px-4 h-14 max-w-5xl mx-auto w-full">

          <Link to="/" className="flex items-center gap-2.5 shrink-0 min-w-0">
            {logoUrl ? (
              <img src={logoUrl} alt="" className="w-8 h-8 rounded-lg object-cover" />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center font-heading font-bold text-sm">
                {ranchName.charAt(0).toUpperCase()}
              </div>
            )}
            <span className="font-heading font-bold text-sm text-foreground truncate max-w-[8rem] sm:max-w-[14rem]">
              {ranchName}
            </span>
          </Link>

          <div className="flex-1 min-w-0 flex">
            <AISearchBar headerStyle={{}} onCalvingAI={openCalvingAI || undefined} onHerdAI={openHerdAI || undefined} />
          </div>

          <nav className="hidden md:flex items-center gap-1 shrink-0">
            {TABS.slice(1).map((tab) => {
              const active = tab.match(location.pathname);
              return (
                <Link
                  key={tab.path}
                  to={tab.path}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-sm font-medium transition-colors',
                    active ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                  )}
                >
                  {tab.label}
                </Link>
              );
            })}
          </nav>

          {user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label="Account menu"
                  className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0 text-sm font-bold transition-colors hover:bg-primary/20"
                >
                  {user.full_name?.[0]?.toUpperCase() ?? user.email?.[0]?.toUpperCase() ?? '?'}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="px-2 py-1.5">
                  <p className="text-sm font-semibold text-foreground truncate">{user.full_name || 'User'}</p>
                  <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setMode(isDark ? 'light' : 'dark')} className="cursor-pointer">
                  {isDark ? <Sun className="w-4 h-4 mr-2" /> : <Moon className="w-4 h-4 mr-2" />}
                  {isDark ? 'Light mode' : 'Dark mode'}
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to="/settings" className="cursor-pointer">
                    <Settings className="w-4 h-4 mr-2" />
                    Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => base44.auth.logout()} className="cursor-pointer text-destructive">
                  <LogOut className="w-4 h-4 mr-2" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {authChecked && !user && (
            <button
              onClick={() => base44.auth.redirectToLogin(window.location.href)}
              className="h-9 px-3 rounded-full bg-primary text-primary-foreground flex items-center gap-1.5 shrink-0 text-xs font-semibold transition-colors hover:bg-primary/90"
            >
              <LogIn className="w-4 h-4" />
              Sign in
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 pb-[calc(4rem+env(safe-area-inset-bottom,0px))] md:pb-8">
        <CalvingAIContext.Provider value={{ openCalvingAI, setOpenCalvingAI, openHerdAI, setOpenHerdAI }}>
          <Outlet />
        </CalvingAIContext.Provider>
      </main>

      <nav className="fixed bottom-0 inset-x-0 z-50 md:hidden border-t border-border bg-card/95 backdrop-blur safe-bottom">
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {TABS.map((tab) => {
            const active = tab.match(location.pathname);
            const Icon = tab.icon;
            return (
              <button
                key={tab.path}
                onClick={() => goToTab(tab)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-1 text-[11px] transition-colors',
                  active ? 'text-primary font-semibold' : 'text-muted-foreground font-medium'
                )}
              >
                {active && <span className="absolute top-0 h-0.5 w-8 rounded-full bg-primary" />}
                <Icon className={cn('w-[22px] h-[22px]', active && 'stroke-[2.4px]')} />
                {tab.label}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
