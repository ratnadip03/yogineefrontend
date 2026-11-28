<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AdminActivity;
use App\Models\Review;
use App\Models\ReviewMedia;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;

class AdminReviewController extends Controller
{
    private function logActivity(Request $request, string $action, string $details): void
    {
        $admin = $request->user();
        AdminActivity::create([
            'action' => $action,
            'details' => $details,
            'admin_id' => $admin?->id,
            'admin_name' => $admin?->name ?? 'Administrator',
        ]);
    }

    public function index(Request $request): JsonResponse
    {
        $query = Review::with(['media', 'customer', 'product', 'moderator']);

        $status = $request->query('status');
        if ($status && in_array($status, ['pending', 'approved', 'rejected', 'hidden'])) {
            $query->where('status', $status);
        }

        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('display_name', 'like', "%{$search}%")
                    ->orWhere('title', 'like', "%{$search}%")
                    ->orWhere('body', 'like', "%{$search}%")
                    ->orWhere('admin_notes', 'like', "%{$search}%");
            });
        }

        // Tab counts
        $counts = [
            'all' => Review::count(),
            'pending' => Review::where('status', 'pending')->count(),
            'approved' => Review::where('status', 'approved')->count(),
            'rejected' => Review::where('status', 'rejected')->count(),
            'hidden' => Review::where('status', 'hidden')->count(),
        ];

        $query->orderByRaw("CASE WHEN status = 'pending' THEN 0 ELSE 1 END")
            ->orderByDesc('is_pinned')
            ->orderBy('sort_order')
            ->orderByDesc('created_at');

        $perPage = max(1, min(100, (int) ($request->query('perPage') ?? $request->query('per_page') ?? 20)));
        $paginated = $query->paginate($perPage);

        return response()->json([
            'data' => collect($paginated->items())->map(fn (Review $r) => $r->toApiArray(true))->values(),
            'counts' => $counts,
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function show(int $id): JsonResponse
    {
        $review = Review::with(['media', 'customer', 'product', 'moderator'])->find($id);

        if (! $review) {
            return response()->json(['message' => 'Review not found.'], 404);
        }

        return response()->json(['data' => $review->toApiArray(true)]);
    }

    public function updateStatus(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate([
            'status' => 'required|in:pending,approved,rejected,hidden',
            'adminNotes' => 'nullable|string|max:1000',
            'admin_notes' => 'nullable|string|max:1000',
        ]);

        $review = Review::find($id);
        if (! $review) {
            return response()->json(['message' => 'Review not found.'], 404);
        }

        $oldStatus = $review->status;
        $review->status = $validated['status'];
        $review->moderator_id = $request->user()?->id;
        $review->moderated_at = now();

        if (isset($validated['adminNotes']) || isset($validated['admin_notes'])) {
            $review->admin_notes = $validated['adminNotes'] ?? $validated['admin_notes'];
        }

        $review->save();

        $this->logActivity(
            $request,
            'review_status_update',
            "Updated review #{$review->id} ({$review->display_name}) status from '{$oldStatus}' to '{$review->status}'."
        );

        return response()->json([
            'message' => "Review #{$review->id} status updated to {$review->status}.",
            'data' => $review->fresh(['media', 'customer'])->toApiArray(true),
        ]);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $review = Review::find($id);
        if (! $review) {
            return response()->json(['message' => 'Review not found.'], 404);
        }

        $validated = $request->validate([
            'displayName' => 'nullable|string|min:2|max:120',
            'display_name' => 'nullable|string|min:2|max:120',
            'title' => 'nullable|string|min:3|max:191',
            'body' => 'nullable|string|min:10|max:2000',
            'isFeatured' => 'nullable|boolean',
            'is_featured' => 'nullable|boolean',
            'isPinned' => 'nullable|boolean',
            'is_pinned' => 'nullable|boolean',
            'sortOrder' => 'nullable|integer',
            'sort_order' => 'nullable|integer',
            'adminNotes' => 'nullable|string|max:1000',
            'admin_notes' => 'nullable|string|max:1000',
        ]);

        if (isset($validated['displayName']) || isset($validated['display_name'])) {
            $review->display_name = $validated['displayName'] ?? $validated['display_name'];
        }
        if (isset($validated['title'])) {
            $review->title = $validated['title'];
        }
        if (isset($validated['body'])) {
            $review->body = $validated['body'];
        }
        if (isset($validated['isFeatured']) || isset($validated['is_featured'])) {
            $review->is_featured = (bool) ($validated['isFeatured'] ?? $validated['is_featured']);
        }
        if (isset($validated['isPinned']) || isset($validated['is_pinned'])) {
            $review->is_pinned = (bool) ($validated['isPinned'] ?? $validated['is_pinned']);
        }
        if (isset($validated['sortOrder']) || isset($validated['sort_order'])) {
            $review->sort_order = (int) ($validated['sortOrder'] ?? $validated['sort_order']);
        }
        if (isset($validated['adminNotes']) || isset($validated['admin_notes'])) {
            $review->admin_notes = $validated['adminNotes'] ?? $validated['admin_notes'];
        }

        $review->save();

        $this->logActivity(
            $request,
            'review_update',
            "Modified review #{$review->id} ({$review->display_name})."
        );

        return response()->json([
            'message' => "Review #{$review->id} details updated.",
            'data' => $review->fresh(['media', 'customer'])->toApiArray(true),
        ]);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $review = Review::with('media')->find($id);
        if (! $review) {
            return response()->json(['message' => 'Review not found.'], 404);
        }

        // Delete any local stored media
        foreach ($review->media as $media) {
            $relativePath = str_replace('/storage/', '', $media->file_path);
            if (Storage::disk('public')->exists($relativePath)) {
                Storage::disk('public')->delete($relativePath);
            }
        }

        $review->delete();

        $this->logActivity(
            $request,
            'review_delete',
            "Deleted review #{$id} ({$review->display_name})."
        );

        return response()->json(['message' => "Review #{$id} deleted successfully."]);
    }
}
