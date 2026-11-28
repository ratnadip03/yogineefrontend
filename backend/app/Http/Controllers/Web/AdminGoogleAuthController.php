<?php

namespace App\Http\Controllers\Web;

use App\Http\Controllers\Controller;
use App\Models\AdminActivity;
use App\Models\AdminUser;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Log;
use Laravel\Socialite\Facades\Socialite;
use Laravel\Socialite\Two\InvalidStateException;
use Throwable;

class AdminGoogleAuthController extends Controller
{
    public function status(): JsonResponse
    {
        return response()->json([
            'data' => [
                'configured' => $this->isConfigured(),
            ],
        ]);
    }

    public function redirect(Request $request): RedirectResponse
    {
        if (! $this->isConfigured()) {
            return redirect('/admin/login?oauth_error=not_configured');
        }

        $intended = $this->sanitizeAdminRedirect($request->query('redirect'));
        $request->session()->put('admin_google_intended_redirect', $intended);

        return Socialite::driver('google')
            ->redirectUrl($this->adminRedirectUrl())
            ->scopes(['openid', 'email', 'profile'])
            ->with(['prompt' => 'select_account'])
            ->redirect();
    }

    public function callback(Request $request): RedirectResponse|Response|JsonResponse
    {
        if (! $this->isConfigured()) {
            return $this->rejectForbidden(
                $request,
                'not_configured',
                'Google Administrator Sign-In is not configured on this server.',
            );
        }

        try {
            // Stateful server-side OAuth code exchange with CSRF/state verification (never stateless)
            $googleUser = Socialite::driver('google')
                ->redirectUrl($this->adminRedirectUrl())
                ->user();
        } catch (InvalidStateException $e) {
            Log::warning('Admin Google OAuth state mismatch', [
                'ip' => $request->ip(),
                'error' => $e->getMessage(),
            ]);

            return $this->rejectForbidden(
                $request,
                'invalid_state',
                'Invalid or expired OAuth state parameter. Please start Administrator Sign-In again.',
            );
        } catch (Throwable $e) {
            Log::warning('Admin Google OAuth exchange failed', [
                'ip' => $request->ip(),
                'error' => $e->getMessage(),
            ]);

            return $this->rejectForbidden(
                $request,
                'oauth_failed',
                'Google Administrator authentication could not be verified.',
            );
        }

        $raw = method_exists($googleUser, 'getRaw') ? $googleUser->getRaw() : ($googleUser->user ?? []);
        $googleSub = trim((string) ($raw['sub'] ?? $googleUser->getId() ?? ''));
        $email = strtolower(trim((string) $googleUser->getEmail()));
        $emailVerified = ($raw['email_verified'] ?? $raw['verified_email'] ?? false) === true;

        if ($googleSub === '' || $email === '' || ! $emailVerified) {
            return $this->rejectForbidden(
                $request,
                'email_unverified',
                'Google account email must be verified before signing in as an administrator.',
                $email ?: null,
            );
        }

        $allowedAdminEmail = $this->allowedAdminEmail();
        if ($allowedAdminEmail === '' || ! hash_equals($allowedAdminEmail, $email)) {
            return $this->rejectForbidden(
                $request,
                'unauthorized_email',
                'Access denied. This Google account is not authorized for the Yoginee Healthcare Admin Panel.',
                $email,
            );
        }

        // Strict verification: matching administrator MUST already exist in admins table.
        // Never auto-create AdminUser accounts from OAuth logins.
        $admin = AdminUser::whereRaw('LOWER(email) = ?', [$allowedAdminEmail])->first();
        if (! $admin || ! $admin->is_active || ! in_array($admin->role, ['admin', 'superadmin'], true)) {
            return $this->rejectForbidden(
                $request,
                'admin_record_missing_or_inactive',
                'No active administrator record exists for this authorized Google account.',
                $email,
            );
        }

        $intended = $this->sanitizeAdminRedirect(
            $request->session()->pull('admin_google_intended_redirect', '/admin'),
        );

        Auth::guard('admin')->login($admin);
        $request->session()->regenerate();

        $admin->last_login_at = now();
        $admin->save();

        AdminActivity::create([
            'action' => 'Admin Google Login',
            'details' => "Administrator signed in via Google ({$admin->email})",
            'admin_id' => $admin->id,
            'admin_name' => $admin->name,
        ]);

        Log::info('Admin Google OAuth login succeeded', [
            'admin_id' => $admin->id,
            'email' => $admin->email,
            'ip' => $request->ip(),
        ]);

        return redirect($intended);
    }

    private function isConfigured(): bool
    {
        $clientId = (string) config('services.google.client_id', '');
        $clientSecret = (string) config('services.google.client_secret', '');

        return $clientId !== ''
            && $clientSecret !== ''
            && ! str_contains($clientId, 'your-google-client-id')
            && $this->allowedAdminEmail() !== '';
    }

    private function allowedAdminEmail(): string
    {
        return strtolower(trim((string) config('services.google.admin_email', '')));
    }

    private function adminRedirectUrl(): string
    {
        return trim((string) config('services.google.admin_redirect'))
            ?: rtrim((string) config('app.url', 'http://localhost:5173'), '/').'/auth/admin/google/callback';
    }

    private function sanitizeAdminRedirect(mixed $raw): string
    {
        $path = is_string($raw) ? trim($raw) : '';
        if ($path === '' || ! str_starts_with($path, '/admin') || str_starts_with($path, '//')) {
            return '/admin';
        }

        return $path;
    }

    private function rejectForbidden(
        Request $request,
        string $reason,
        string $message,
        ?string $attemptedEmail = null,
    ): Response|JsonResponse {
        Log::warning('Admin Google OAuth rejected', [
            'reason' => $reason,
            'attempted_email' => $attemptedEmail,
            'ip' => $request->ip(),
        ]);

        AdminActivity::create([
            'action' => 'Admin Google Login Rejected',
            'details' => "Rejected Google Admin OAuth ({$reason})"
                .($attemptedEmail ? " for {$attemptedEmail}" : ''),
            'admin_id' => null,
            'admin_name' => $attemptedEmail ?: 'Unauthorized User',
        ]);

        if ($request->expectsJson()) {
            return response()->json(['message' => $message], 403);
        }

        $safeTitle = e('403 Forbidden — Administrator Access Denied');
        $safeMessage = e($message);

        $html = <<<HTML
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>{$safeTitle}</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f6f4ef; color: #1f2421; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 440px; width: 100%; background: #fff; border: 1px solid #e2ddd3; border-radius: 14px; padding: 28px; box-shadow: 0 8px 30px rgba(0,0,0,0.06); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; background: #fef2f2; color: #b91c1c; font-size: 12px; font-weight: 600; margin-bottom: 12px; }
    h1 { font-size: 20px; margin: 0 0 10px; }
    p { font-size: 14px; line-height: 1.6; color: #52525b; margin: 0 0 20px; }
    a { display: inline-block; padding: 10px 16px; border-radius: 8px; background: #1f4e3d; color: #fff; text-decoration: none; font-size: 14px; font-weight: 600; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">HTTP 403 Forbidden</span>
    <h1>Administrator Access Denied</h1>
    <p>{$safeMessage}</p>
    <a href="/admin/login">Return to Admin Sign In</a>
  </main>
</body>
</html>
HTML;

        return response($html, 403)->header('Content-Type', 'text/html; charset=UTF-8');
    }
}
