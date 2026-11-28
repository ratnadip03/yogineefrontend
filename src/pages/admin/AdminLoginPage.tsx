import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { AlertTriangle, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button, Input } from '../../components/ui';
import { env } from '../../config';
import { apiRequest } from '../../services/api/httpClient';
import { useAuthStore } from '../../stores';

const schema = z.object({
  identifier: z.string().min(3, 'Administrator email or username is required'),
  password: z.string().min(4, 'Password is required'),
});

type AdminLoginForm = z.infer<typeof schema>;

const ADMIN_OAUTH_MESSAGES: Record<string, string> = {
  not_configured: 'Google Administrator Sign-In is not configured on this server.',
  invalid_state: 'OAuth verification expired or state mismatch. Please try again.',
  oauth_failed: 'Google authentication could not be verified. Please try again.',
};

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { loginAdmin, isLoading, adminSessionExpired, clearAdminExpired } = useAuthStore();
  const [showPass, setShowPass] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(
    env.dataMode !== 'api' ? false : null,
  );

  const oauthErrorParam = searchParams.get('oauth_error');
  const fromPath = (location.state as { from?: string } | null)?.from;
  const redirectTarget = fromPath && fromPath.startsWith('/admin') ? fromPath : '/admin';

  useEffect(() => {
    if (env.dataMode !== 'api') {
      return;
    }
    let mounted = true;
    void apiRequest<{ configured: boolean }>('/admin/auth/google/status')
      .then((res) => {
        if (mounted) setGoogleConfigured(Boolean(res?.configured));
      })
      .catch(() => {
        if (mounted) setGoogleConfigured(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleGoogleAdminLogin = () => {
    setLoginError(null);
    clearAdminExpired();
    if (env.dataMode !== 'api' || googleConfigured === false) {
      setLoginError(ADMIN_OAUTH_MESSAGES.not_configured);
      return;
    }
    window.location.assign(`/auth/admin/google/redirect?redirect=${encodeURIComponent(redirectTarget)}`);
  };

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<AdminLoginForm>({
    resolver: zodResolver(schema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = async (vals: AdminLoginForm) => {
    setLoginError(null);
    clearAdminExpired();
    try {
      await loginAdmin(vals.identifier, vals.password);
      toast.success('Signed in to Administrator Dashboard');
      navigate('/admin', { replace: true });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed';
      setLoginError(msg);
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-text-primary">Administrator Sign In</h1>
        <p className="text-sm text-text-secondary mt-1">
          Yoginee Healthcare Operations &amp; Store Management
        </p>
      </div>

      {adminSessionExpired && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>Your administrator session expired. Please sign in again.</span>
        </div>
      )}

      {env.dataMode === 'mock' && env.isDev && !env.isProd ? (
        <div className="rounded-lg bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 space-y-1">
          <p className="font-semibold flex items-center gap-1.5">
            <ShieldAlert className="h-4 w-4 text-amber-700" /> DEVELOPMENT DEMONSTRATION ONLY
          </p>
          <p>
            Demo mode is active. Switch <code>VITE_DATA_MODE=api</code> for MySQL-backed
            administrator authentication.
          </p>
        </div>
      ) : (
        <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900">
          Connected to Laravel API mode ({env.apiBaseUrl}). Server-side administrator credentials required.
        </div>
      )}

      {(loginError || oauthErrorParam) && (
        <div role="alert" className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-error font-medium">
          {loginError || ADMIN_OAUTH_MESSAGES[oauthErrorParam!] || ADMIN_OAUTH_MESSAGES.oauth_failed}
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Input
          label="Admin Email or Username"
          placeholder="admin@yogineehealthcare.com"
          {...register('identifier')}
          error={errors.identifier?.message}
        />
        <Input
          label="Password"
          type={showPass ? 'text' : 'password'}
          placeholder="Enter password"
          {...register('password')}
          error={errors.password?.message}
          rightIcon={
            <button
              type="button"
              onClick={() => setShowPass((s) => !s)}
              aria-label="Toggle password visibility"
              className="cursor-pointer"
            >
              {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
        />
        <Button type="submit" fullWidth size="lg" loading={isLoading}>
          Sign In to Admin Panel
        </Button>
      </form>

      <div className="relative flex items-center py-1">
        <div className="flex-grow border-t border-border" />
        <span className="mx-3 text-[11px] uppercase tracking-wider text-text-secondary">or</span>
        <div className="flex-grow border-t border-border" />
      </div>

      <button
        type="button"
        onClick={handleGoogleAdminLogin}
        disabled={isLoading || env.dataMode !== 'api'}
        className="w-full h-11 rounded-lg border border-border bg-white text-text-primary text-sm font-medium hover:bg-gray-50 hover:border-gray-300 transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
          <path
            fill="#4285F4"
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
          />
          <path
            fill="#FBBC05"
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
          />
        </svg>
        <span>Continue with Google</span>
      </button>
      <p className="text-[11px] text-center text-text-secondary">
        Restricted to the authorized Yoginee Healthcare administrator Google account.
      </p>
    </div>
  );
};
