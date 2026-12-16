import React, { useEffect, useState } from 'react';
import {
  Building2,
  ChevronDown,
  ClipboardList,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Toaster } from '@/components/ui/sonner';
import { AdminView } from './components/AdminView.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CatalogsView } from './components/CatalogsView.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { EmployeeDetailView, type DetailTabKey } from './components/EmployeeDetailView.tsx';
import { EmployeeListView } from './components/EmployeeListView.tsx';
import { ReportsView } from './components/ReportsView.tsx';
import { ROLE_LABELS, RoleAvatar } from './components/StatusLabel.tsx';
import { apiFetch, getAuthToken, setAuthToken } from './lib/api.ts';
import type { AuthUser, Department, Position, UserRole, WorkUnit } from './types/hrm.ts';

const ROLE_SHORT_TAGS: Record<UserRole, string> = {
  admin: 'ADMIN',
  hcns: 'HCNS',
  department_manager: 'QUẢN LÝ',
  viewer: 'XEM',
};

type NavKey = 'dashboard' | 'employees' | 'catalogs' | 'reports' | 'users' | 'audit';

export default function App() {
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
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

  function notify(type: 'success' | 'error', message: string) {
    if (type === 'success') {
      toast.success(message);
    } else {
      toast.error(message);
    }
  }

  async function checkSystemStatus() {
    setAuthStatusLoading(true);
    try {
      const res = await apiFetch<{
        adminPasscodeEnabled: boolean;
      }>('/api/auth/status');
      setAdminPasscodeEnabled(res.adminPasscodeEnabled);

      const savedToken = getAuthToken();
      if (savedToken) {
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
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-sm text-muted-foreground">Đang khởi động TungYang HRM...</div>
        <Toaster position="bottom-right" />
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <AuthScreen
          adminPasscodeEnabled={adminPasscodeEnabled}
          onAuthenticated={(user) => {
            setCurrentUser(user);
          }}
        />
        <Toaster position="bottom-right" />
      </>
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
    {
      key: 'catalogs',
      label: 'Phòng ban & Bộ phận',
      icon: Building2,
      visible: currentUser.role === 'admin',
    },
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

  const isAdminOnlyPage =
    activeNav === 'catalogs' || activeNav === 'users' || activeNav === 'audit';
  const effectiveNav: NavKey =
    isAdminOnlyPage && currentUser.role !== 'admin' ? 'dashboard' : activeNav;

  const pageTitles: Record<NavKey, string> = {
    dashboard: 'Tổng quan nhân sự',
    employees: selectedEmployeeId ? 'Chi tiết hồ sơ nhân viên' : 'Danh sách hồ sơ nhân viên',
    catalogs: 'Quản lý phòng ban, bộ phận & chức vụ',
    reports: 'Báo cáo nhân sự & Xuất Excel',
    users: 'Quản lý tài khoản & Phân quyền',
    audit: 'Nhật ký thao tác hệ thống',
  };

  return (
    <div className="min-h-screen bg-background flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-64 bg-sidebar border-r border-sidebar-border shrink-0">
        <div className="h-16 px-5 border-b border-sidebar-border flex items-center gap-3">
          <img
            src="/assets/aistudio/favicon_ceec3121.webp"
            alt="TungYang HRM"
            className="w-9 h-9 rounded-full object-cover shrink-0 ring-1 ring-[#F4B400]/50 shadow-xs"
          />
          <span className="font-display font-bold text-base text-foreground tracking-tight whitespace-nowrap">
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
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                    isActive
                      ? 'bg-[#991B1B] text-white shadow-xs'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#F4B400]' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 bg-sidebar h-full flex flex-col border-r border-sidebar-border z-10 shadow-xl">
            <div className="h-16 px-5 border-b border-sidebar-border flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/favicon_ceec3121.webp"
                  alt="TungYang HRM"
                  className="w-8 h-8 rounded-full object-cover shrink-0 ring-1 ring-[#F4B400]/50"
                />
                <span className="font-display font-bold text-base text-foreground">
                  TungYang HRM
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Đóng menu"
              >
                <X className="w-4 h-4" />
              </Button>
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
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        isActive
                          ? 'bg-[#991B1B] text-white'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#F4B400]' : ''}`} />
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
        <header className="h-16 bg-card border-b border-border px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden -ml-2"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </Button>
            <h1 className="text-base font-semibold text-foreground truncate">
              {pageTitles[effectiveNav]}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <button
                    type="button"
                    className="flex items-center gap-2.5 rounded-full border border-stone-300 bg-stone-50/90 hover:bg-stone-100/90 pl-1.5 pr-3 py-1 transition-colors cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#991B1B]/40"
                  />
                }
              >
                <RoleAvatar role={currentUser.role} />
                <span className="hidden sm:flex flex-col items-start text-left leading-tight">
                  <span className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-stone-900 whitespace-nowrap">
                      {currentUser.full_name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#FEF3C7] text-[#B45309] border border-[#F4B400]/50 text-[10px] font-bold uppercase tracking-wide leading-none">
                      {ROLE_SHORT_TAGS[currentUser.role] || currentUser.role}
                    </span>
                  </span>
                  <span className="text-[11px] text-stone-500 font-mono mt-0.5 whitespace-nowrap">
                    @{currentUser.username} ·{' '}
                    {currentUser.department_name ||
                      ROLE_LABELS[currentUser.role] ||
                      currentUser.role}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="py-1.5">
                    <div className="font-semibold text-foreground text-xs">
                      {currentUser.full_name}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-normal truncate mt-0.5">
                      {currentUser.email || `@${currentUser.username}`}
                    </div>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={handleLogout} className="cursor-pointer">
                  <LogOut className="w-4 h-4" />
                  <span>Đăng xuất</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 w-full overflow-x-hidden">
          <div
            key={`${effectiveNav}-${selectedEmployeeId ?? 'root'}`}
            className="animate-step-in"
          >
            {effectiveNav === 'dashboard' && (
              <DashboardView
                onOpenEmployee={(id, tab) => handleOpenEmployee(id, tab)}
                onNavigateEmployees={(statusFilter = '') => {
                  setEmployeeStatusFilter(statusFilter);
                  setSelectedEmployeeId(null);
                  setActiveNav('employees');
                }}
              />
            )}

            {effectiveNav === 'employees' && !selectedEmployeeId && (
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

            {effectiveNav === 'employees' && selectedEmployeeId && (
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

            {effectiveNav === 'catalogs' && currentUser.role === 'admin' && (
              <CatalogsView
                currentUser={currentUser}
                departments={departments}
                workUnits={workUnits}
                positions={positions}
                onRefresh={loadCatalogs}
                onNotify={notify}
              />
            )}

            {effectiveNav === 'reports' && (
              <ReportsView
                currentUser={currentUser}
                departments={departments}
                workUnits={workUnits}
                positions={positions}
                onNotify={notify}
              />
            )}

            {(effectiveNav === 'users' || effectiveNav === 'audit') &&
              currentUser.role === 'admin' && (
                <AdminView
                  section={effectiveNav}
                  departments={departments}
                  onNotify={notify}
                />
              )}
          </div>
        </main>
      </div>

      <Toaster position="bottom-right" richColors />
    </div>
  );
}
