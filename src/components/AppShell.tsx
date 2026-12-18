import { useState, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  ClipboardPlus,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  Stethoscope,
  X,
} from 'lucide-react';
import { UserRole } from '../core/types';
import type { AuthUser } from '../types/api';

export type AppView =
  | 'patient-dashboard'
  | 'symptom-assessment'
  | 'assessment-result'
  | 'doctor-dashboard'
  | 'patient-details'
  | 'explainable-ai'
  | 'admin-dashboard'
  | 'analytics'
  | 'profile-settings';

interface AppShellProps {
  user: AuthUser;
  activeView: AppView;
  breadcrumb: string;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  activeView,
  breadcrumb,
  onNavigate,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems: Array<{ id: AppView; label: string; Icon: typeof LayoutDashboard }> = [];

  if (user.role === UserRole.PATIENT) {
    navItems.push(
      { id: 'patient-dashboard', label: 'My Assessments', Icon: LayoutDashboard },
      { id: 'symptom-assessment', label: 'New Triage Intake', Icon: ClipboardPlus },
      { id: 'profile-settings', label: 'Health Profile', Icon: Settings }
    );
  } else if (user.role === UserRole.DOCTOR) {
    navItems.push(
      { id: 'doctor-dashboard', label: 'Triage Queue', Icon: Stethoscope },
      { id: 'explainable-ai', label: 'Explainable AI & ML', Icon: BrainCircuit },
      { id: 'analytics', label: 'Clinical Analytics', Icon: BarChart3 },
      { id: 'profile-settings', label: 'Profile & Settings', Icon: Settings }
    );
  } else {
    navItems.push(
      { id: 'admin-dashboard', label: 'Admin Console', Icon: Shield },
      { id: 'doctor-dashboard', label: 'Triage Queue', Icon: Stethoscope },
      { id: 'explainable-ai', label: 'Explainable AI & ML', Icon: BrainCircuit },
      { id: 'analytics', label: 'Platform Analytics', Icon: BarChart3 },
      { id: 'profile-settings', label: 'System Settings', Icon: Settings }
    );
  }

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-slate-950 text-slate-200 border-r border-slate-900">
        <div className="h-16 px-6 flex items-center gap-2.5 border-b border-slate-900">
          <Activity className="w-5 h-5 text-teal-400 shrink-0" aria-hidden="true" />
          <span className="font-display font-bold text-base text-white tracking-tight whitespace-nowrap">
            MedTriage AI
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.Icon;
            const isActive =
              activeView === item.id ||
              (item.id === 'doctor-dashboard' && activeView === 'patient-details') ||
              (item.id === 'patient-dashboard' && activeView === 'assessment-result');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-teal-600/20 text-teal-300'
                    : 'text-slate-400 hover:text-white hover:bg-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-900 space-y-3">
          <div className="flex items-center gap-3">
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-xs font-semibold text-teal-300 shrink-0">
                {user.fullName
                  .split(' ')
                  .map((p) => p[0])
                  .slice(0, 2)
                  .join('')}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {user.role} {user.patientCode ? `· ${user.patientCode}` : ''}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-900 hover:bg-slate-800 hover:text-white transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] bg-slate-950 text-white flex flex-col h-full p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-display font-bold text-base">MedTriage AI</span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1">
              {navItems.map((item) => {
                const Icon = item.Icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-lg text-sm font-medium ${
                      activeView === item.id
                        ? 'bg-teal-600/20 text-teal-300'
                        : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={onLogout}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-sm text-slate-200"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-700 truncate">{breadcrumb}</span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user.role === UserRole.PATIENT && activeView !== 'symptom-assessment' && (
              <button
                type="button"
                onClick={() => onNavigate('symptom-assessment')}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-600 rounded-lg hover:bg-teal-700 transition-colors whitespace-nowrap shrink-0"
              >
                New Assessment
              </button>
            )}
            <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
              {user.role} Workspace
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
