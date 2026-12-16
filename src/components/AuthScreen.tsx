import React, { useState } from 'react';
import { KeyRound, Lock, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import type { AuthUser } from '../types/hrm.ts';

interface AuthScreenProps {
  adminPasscodeEnabled: boolean;
  onAuthenticated: (user: AuthUser) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  adminPasscodeEnabled,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'credentials' | 'passcode'>('credentials');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const payload =
        mode === 'passcode' ? { passcode } : { username, password };
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center py-12 px-4 sm:px-6 lg:px-8">
      <div className="sm:mx-auto sm:w-full sm:max-w-md animate-step-in">
        <div className="flex items-center justify-center gap-3 mb-6">
          <img
            src="/assets/aistudio/favicon_ceec3121.webp"
            alt="TungYang HRM"
            className="w-11 h-11 rounded-full object-cover shadow-xs ring-1 ring-[#F4B400]/60 shrink-0"
          />
          <div>
            <h1 className="text-xl font-bold text-foreground tracking-tight">TungYang HRM</h1>
            <p className="text-xs text-muted-foreground">Hệ thống quản lý hồ sơ nhân sự nội bộ</p>
          </div>
        </div>

        <Card className="border-t-4 border-t-[#991B1B] shadow-sm py-6 gap-5">
          <CardHeader className="px-6">
            <CardTitle className="text-lg font-semibold">Đăng nhập hệ thống</CardTitle>
            <CardDescription>
              Phòng Hành chính Nhân sự — Công ty TungYang
            </CardDescription>
          </CardHeader>

          <CardContent className="px-6 space-y-5">
            {adminPasscodeEnabled && (
              <Tabs
                value={mode}
                onValueChange={(val) => setMode(val as 'credentials' | 'passcode')}
              >
                <TabsList className="w-full grid grid-cols-2">
                  <TabsTrigger value="credentials">Tài khoản & Mật khẩu</TabsTrigger>
                  <TabsTrigger value="passcode">Mã quản trị</TabsTrigger>
                </TabsList>
              </Tabs>
            )}

            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              {mode === 'credentials' ? (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-username">Tên đăng nhập hoặc Email</Label>
                    <div className="relative">
                      <UserRound className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="login-username"
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="admin hoặc email@tungyang.vn"
                        className="pl-9 h-9"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="login-password">Mật khẩu</Label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="login-password"
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="pl-9 h-9"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-1.5">
                  <Label htmlFor="login-passcode">Mã truy cập quản trị (ADMIN_PASSCODE)</Label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="login-passcode"
                      type="password"
                      required
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Nhập mã quản trị"
                      className="pl-9 h-9"
                    />
                  </div>
                </div>
              )}

              <Button
                type="submit"
                disabled={loading}
                className="w-full h-10 text-sm font-medium"
              >
                {loading ? 'Đang xác thực...' : 'Đăng nhập'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
