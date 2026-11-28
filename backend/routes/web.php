<?php

use App\Http\Controllers\Web\AdminGoogleAuthController;
use App\Http\Controllers\Web\GoogleAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return response()->json([
        'app' => 'Yoginee Healthcare API',
        'version' => 'v1',
        'status' => 'ok',
    ]);
});

// Google OAuth Authorization-Code Flow (stateful session verification enabled)
Route::middleware('throttle:20,1')->group(function (): void {
    Route::get('/auth/google/redirect', [GoogleAuthController::class, 'redirect'])->name('oauth.google.redirect');
    Route::get('/auth/google/callback', [GoogleAuthController::class, 'callback'])->name('oauth.google.callback');
});

// Exclusive Administrator Google OAuth Flow (strictly separated from customer auth)
Route::middleware('throttle:admin-google-oauth')->group(function (): void {
    Route::get('/auth/admin/google/redirect', [AdminGoogleAuthController::class, 'redirect'])->name('oauth.admin.google.redirect');
    Route::get('/auth/admin/google/callback', [AdminGoogleAuthController::class, 'callback'])->name('oauth.admin.google.callback');
});
