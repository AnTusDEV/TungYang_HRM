import React, { useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  UserRound,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { AdminView } from './components/AdminView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CatalogsView } from './components/CatalogsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { EmployeeDetailView, type DetailTabKey } from './components/EmployeeDetailView.tsx';
import { EmployeeListView } from './components/EmployeeListView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { ROLE_LABELS } from './components/StatusLabel.tsx';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api.ts';
import type { AuthUser, Department, Position, WorkUnit } from './types/hrm.ts';

type NavKey = 'dashboard' | 'employees' | 'catalogs' | 'reports' | 'users' | 'audit';

export default function App() {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [adminPasscodeEnabled, setAdminPasscodeEnabled] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [activeNav, setActiveNav] = useState<NavKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [selectedEmployeeId, setSelectedEmployeeId] = useState<number | null>(null);
  const [selectedEmployeeTab, setSelectedEmployeeTab] = useState<DetailTabKey>('personal');
  const [employeeStatusFilter, setEmployeeStatusFilter] = useState<string>('');

  const [departments, setDepartments] = useState<Department[]>([]);
  const [workUnits, setWorkUnits] = useState<WorkUnit[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);

  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  function notify(type: 'success' | 'error', message: string) {
    setToast({ type, message });
    setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }

  async function checkSystemStatus() {
    setAuthStatusLoading(true);
    try {
      const res = await apiFetch<{
        initialized: boolean;
        adminPasscodeEnabled: boolean;
      }>('/api/auth/status');
      setInitialized(res.initialized);
      setAdminPasscodeEnabled(res.adminPasscodeEnabled);

      const savedToken = getAuthToken();
      if (savedToken && res.initialized) {
        try {
          const me = await apiFetch<{ user: AuthUser }>('/api/auth/me');
          setCurrentUser(me.user);
        } catch {
          setAuthToken(null);
          setCurrentUser(null);
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setAuthStatusLoading(false);
    }
  }

  async function loadCatalogs() {
    try {
      const res = await apiFetch<{
        departments: Department[];
        workUnits: WorkUnit[];
        positions: Position[];
      }>('/api/catalogs');
      setDepartments(res.departments);
      setWorkUnits(res.workUnits);
      setPositions(res.positions);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Không thể tải danh mục.');
    }
  }

  useEffect(() => {
    void checkSystemStatus();
  }, []);

  useEffect(() => {
    if (currentUser) {
      void loadCatalogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser]);

  function handleLogout() {
    setAuthToken(null);
    setCurrentUser(null);
    setSelectedEmployeeId(null);
    setActiveNav('dashboard');
    void checkSystemStatus();
  }

  function handleOpenEmployee(id: number, tab: DetailTabKey = 'personal') {
    setSelectedEmployeeId(id);
    setSelectedEmployeeTab(tab);
    setActiveNav('employees');
  }

  if (authStatusLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm text-slate-500">Đang khởi động TungYang HRM...</div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        initialized={initialized}
        adminPasscodeEnabled={adminPasscodeEnabled}
        onAuthenticated={(user) => {
          setCurrentUser(user);
          setInitialized(true);
        }}
      />
    );
  }

  const navItems: {
    key: NavKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }[] = [
    { key: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard, visible: true },
    { key: 'employees', label: 'Hồ sơ nhân viên', icon: Users, visible: true },
    { key: 'catalogs', label: 'Phòng ban & Bộ phận', icon: Building2, visible: true },
    { key: 'reports', label: 'Báo cáo & Xuất Excel', icon: FileSpreadsheet, visible: true },
    {
      key: 'users',
      label: 'Phân quyền & Tài khoản',
      icon: ShieldCheck,
      visible: currentUser.role === 'admin',
    },
    {
      key: 'audit',
      label: 'Nhật ký thao tác',
      icon: ClipboardList,
      visible: currentUser.role === 'admin',
    },
  ];

  const pageTitles: Record<NavKey, string> = {
    dashboard: 'Tổng quan nhân sự',
    employees: selectedEmployeeId ? 'Chi tiết hồ sơ nhân viên' : 'Danh sách hồ sơ nhân viên',
    catalogs: 'Quản lý phòng ban, bộ phận & chức vụ',
    reports: 'Báo cáo nhân sự & Xuất Excel',
    users: 'Quản lý tài khoản & Phân quyền',
    audit: 'Nhật ký thao tác hệ thống',
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-white border-r border-slate-200 shrink-0">
        <div className="h-16 px-5 border-b border-slate-200 flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Building2 className="w-4 h-4" />
          </div>
          <span className="font-display font-bold text-base text-slate-900 tracking-tight whitespace-nowrap">
            TungYang HRM
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems
            .filter((n) => n.visible)
            .map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.key);
                    if (item.key !== 'employees') setSelectedEmployeeId(null);
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-blue-50 text-blue-700'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
          <div className="font-medium text-slate-700 truncate">{currentUser.full_name}</div>
          <div className="mt-0.5">
            {ROLE_LABELS[currentUser.role] || currentUser.role}
            {currentUser.department_name ? ` · ${currentUser.department_name}` : ''}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-white h-full flex flex-col border-r border-slate-200 z-10">
            <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display font-bold text-base text-slate-900">
                TungYang HRM
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {navItems
                .filter((n) => n.visible)
                .map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.key;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setActiveNav(item.key);
                        if (item.key !== 'employees') setSelectedEmployeeId(null);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                        isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-600'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">TungYang HRM</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{pageTitles[activeNav]}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-600">
              <UserRound className="w-4 h-4 text-slate-400" />
              <span className="font-medium text-slate-800">{currentUser.full_name}</span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>{ROLE_LABELS[currentUser.role] || currentUser.role}</span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeNav === 'dashboard' && (
            <DashboardView
              onOpenEmployee={(id, tab) => handleOpenEmployee(id, tab)}
              onNavigateEmployees={(statusFilter = '') => {
                setEmployeeStatusFilter(statusFilter);
                setSelectedEmployeeId(null);
                setActiveNav('employees');
              }}
            />
          )}

          {activeNav === 'employees' && !selectedEmployeeId && (
            <EmployeeListView
              currentUser={currentUser}
              departments={departments}
              workUnits={workUnits}
              positions={positions}
              initialStatusFilter={employeeStatusFilter}
              onOpenEmployee={(id) => handleOpenEmployee(id, 'personal')}
              onRefreshCatalogs={() => {
                void loadCatalogs();
              }}
              onNotify={notify}
            />
          )}

          {activeNav === 'employees' && selectedEmployeeId && (
            <EmployeeDetailView
              employeeId={selectedEmployeeId}
              initialTab={selectedEmployeeTab}
              departments={departments}
              workUnits={workUnits}
              positions={positions}
              onBack={() => setSelectedEmployeeId(null)}
              onNotify={notify}
            />
          )}

          {activeNav === 'catalogs' && (
            <CatalogsView
              currentUser={currentUser}
              departments={departments}
              workUnits={workUnits}
              positions={positions}
              onRefresh={loadCatalogs}
              onNotify={notify}
            />
          )}

          {activeNav === 'reports' && (
            <ReportsView
              currentUser={currentUser}
              departments={departments}
              workUnits={workUnits}
              positions={positions}
              onNotify={notify}
            />
          )}

          {(activeNav === 'users' || activeNav === 'audit') && (
            <AdminView
              section={activeNav}
              departments={departments}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl border shadow-lg flex items-center gap-2.5 text-sm ${
            toast.type === 'success'
              ? 'bg-white border-emerald-200 text-emerald-800'
              : 'bg-white border-rose-200 text-rose-800'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
