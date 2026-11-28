<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AdminActivity;
use App\Models\Announcement;
use App\Models\Banner;
use App\Models\Category;
use App\Models\Coupon;
use App\Models\Customer;
use App\Models\Faq;
use App\Models\HomepageSection;
use App\Models\Order;
use App\Models\PolicyPage;
use App\Models\Product;
use App\Models\ReviewMedia;
use App\Models\SiteSetting;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AdminController extends Controller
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

    public function dashboard(): JsonResponse
    {
        $orders = Order::all();
        $products = Product::all();

        return response()->json([
            'data' => [
                'totalSales' => (int) $orders->where('fulfillment_status', '!=', 'cancelled')->sum('total_paise'),
                'totalRevenue' => (int) $orders->where('payment_status', 'paid')->sum('total_paise'),
                'totalOrders' => $orders->count(),
                'pendingOrders' => $orders->where('fulfillment_status', 'placed')->count(),
                'confirmedOrders' => $orders->where('fulfillment_status', 'confirmed')->count(),
                'packedOrders' => $orders->where('fulfillment_status', 'packed')->count(),
                'shippedOrders' => $orders->where('fulfillment_status', 'shipped')->count(),
                'deliveredOrders' => $orders->where('fulfillment_status', 'delivered')->count(),
                'cancelledOrders' => $orders->where('fulfillment_status', 'cancelled')->count(),
                'totalCustomers' => Customer::count(),
                'totalProducts' => $products->count(),
                'activeProducts' => $products->where('status', 'published')->count(),
                'outOfStockProducts' => $products->where('stock', '<=', 0)->count(),
                'lowStockProducts' => $products->filter(fn (Product $p) => $p->stock > 0 && $p->stock <= $p->low_stock_threshold)->count(),
            ],
        ]);
    }

    public function revenueChart(): JsonResponse
    {
        $rows = Order::where('fulfillment_status', '!=', 'cancelled')
            ->selectRaw('DATE(created_at) as d, SUM(total_paise) as rev, COUNT(*) as cnt')
            ->groupBy('d')
            ->orderBy('d')
            ->limit(30)
            ->get()
            ->map(fn ($r) => ['date' => (string) $r->d, 'revenue' => (int) $r->rev, 'orders' => (int) $r->cnt]);

        return response()->json(['data' => $rows]);
    }

    public function topProducts(Request $request): JsonResponse
    {
        $limit = max(1, min(20, (int) $request->query('limit', 5)));
        $rows = DB::table('order_items')
            ->select('product_id', 'product_name', 'image', DB::raw('SUM(quantity) as sold_count'), DB::raw('SUM(quantity * price_paise) as rev'))
            ->groupBy('product_id', 'product_name', 'image')
            ->orderByDesc('sold_count')
            ->limit($limit)
            ->get()
            ->map(fn ($r) => [
                'productId' => (string) $r->product_id,
                'productName' => $r->product_name,
                'image' => $r->image ?? '',
                'soldCount' => (int) $r->sold_count,
                'revenuePaise' => (int) $r->rev,
            ]);

        return response()->json(['data' => $rows]);
    }

    public function activity(Request $request): JsonResponse
    {
        $limit = max(1, min(50, (int) $request->query('limit', 10)));
        $items = AdminActivity::orderByDesc('created_at')->limit($limit)->get();

        return response()->json(['data' => $items->map(fn (AdminActivity $a) => $a->toApiArray())->values()]);
    }

    public function products(Request $request): JsonResponse
    {
        $query = Product::with('variants');
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where('name', 'like', "%{$search}%")->orWhere('sku', 'like', "%{$search}%");
        }
        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }
        $perPage = max(1, min(100, (int) ($request->query('perPage') ?? 20)));
        $paginated = $query->orderByDesc('id')->paginate($perPage);

        return response()->json([
            'data' => collect($paginated->items())->map(fn (Product $p) => $p->toApiArray())->values(),
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function productShow(int $id): JsonResponse
    {
        $product = Product::with('variants')->find($id);
        if (! $product) {
            return response()->json(['message' => 'Product not found.'], 404);
        }

        return response()->json(['data' => $product->toApiArray()]);
    }

    public function productStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'slug' => ['required', 'string', 'max:191', 'unique:products,slug'],
            'sku' => ['required', 'string', 'max:80', 'unique:products,sku'],
            'categoryId' => ['required', 'integer', 'exists:categories,id'],
            'description' => ['required', 'string'],
            'shortDescription' => ['nullable', 'string', 'max:500'],
            'ingredients' => ['nullable', 'string'],
            'usage' => ['nullable', 'string'],
            'safetyInfo' => ['nullable', 'string'],
            'additionalDetails' => ['nullable', 'string'],
            'mrpPaise' => ['required', 'integer', 'min:0'],
            'pricePaise' => ['required', 'integer', 'min:0'],
            'stock' => ['required', 'integer', 'min:0'],
            'lowStockThreshold' => ['sometimes', 'integer', 'min:0'],
            'images' => ['required', 'array', 'min:1'],
            'videoUrl' => ['nullable', 'string', 'max:500'],
            'badge' => ['nullable', 'string', 'max:32'],
            'isFeatured' => ['sometimes', 'boolean'],
            'isBestSeller' => ['sometimes', 'boolean'],
            'status' => ['sometimes', 'in:published,draft,archived'],
            'variants' => ['sometimes', 'array'],
        ]);

        $product = DB::transaction(function () use ($validated): Product {
            $p = Product::create([
                'category_id' => (int) $validated['categoryId'],
                'name' => $validated['name'],
                'slug' => $validated['slug'],
                'sku' => $validated['sku'],
                'description' => $validated['description'],
                'short_description' => $validated['shortDescription'] ?? '',
                'ingredients' => $validated['ingredients'] ?? '',
                'usage' => $validated['usage'] ?? '',
                'safety_info' => $validated['safetyInfo'] ?? '',
                'additional_details' => $validated['additionalDetails'] ?? null,
                'mrp_paise' => $validated['mrpPaise'],
                'price_paise' => $validated['pricePaise'],
                'stock' => $validated['stock'],
                'low_stock_threshold' => $validated['lowStockThreshold'] ?? 10,
                'images' => $validated['images'],
                'video_url' => $validated['videoUrl'] ?? null,
                'badge' => $validated['badge'] ?? '',
                'is_featured' => (bool) ($validated['isFeatured'] ?? false),
                'is_best_seller' => (bool) ($validated['isBestSeller'] ?? false),
                'status' => $validated['status'] ?? 'published',
            ]);

            foreach ($validated['variants'] ?? [] as $v) {
                $p->variants()->create([
                    'name' => $v['name'],
                    'sku' => $v['sku'],
                    'mrp_paise' => (int) $v['mrpPaise'],
                    'price_paise' => (int) $v['pricePaise'],
                    'stock' => (int) $v['stock'],
                    'is_default' => (bool) ($v['isDefault'] ?? false),
                ]);
            }

            return $p;
        });

        $this->logActivity($request, 'Product Created', "Created product: {$product->name}");

        return response()->json(['data' => $product->fresh('variants')->toApiArray()], 201);
    }

    public function productUpdate(Request $request, int $id): JsonResponse
    {
        $product = Product::find($id);
        if (! $product) {
            return response()->json(['message' => 'Product not found.'], 404);
        }

        $data = $request->all();
        DB::transaction(function () use ($product, $data): void {
            $map = [
                'name' => 'name',
                'slug' => 'slug',
                'sku' => 'sku',
                'categoryId' => 'category_id',
                'description' => 'description',
                'shortDescription' => 'short_description',
                'ingredients' => 'ingredients',
                'usage' => 'usage',
                'safetyInfo' => 'safety_info',
                'additionalDetails' => 'additional_details',
                'mrpPaise' => 'mrp_paise',
                'pricePaise' => 'price_paise',
                'stock' => 'stock',
                'lowStockThreshold' => 'low_stock_threshold',
                'images' => 'images',
                'videoUrl' => 'video_url',
                'badge' => 'badge',
                'isFeatured' => 'is_featured',
                'isBestSeller' => 'is_best_seller',
                'status' => 'status',
            ];

            $updates = [];
            foreach ($map as $camel => $col) {
                if (array_key_exists($camel, $data)) {
                    $updates[$col] = $data[$camel];
                }
            }
            if (! empty($updates)) {
                $product->update($updates);
            }

            if (array_key_exists('variants', $data) && is_array($data['variants'])) {
                $product->variants()->delete();
                foreach ($data['variants'] as $v) {
                    $product->variants()->create([
                        'name' => $v['name'],
                        'sku' => $v['sku'],
                        'mrp_paise' => (int) $v['mrpPaise'],
                        'price_paise' => (int) $v['pricePaise'],
                        'stock' => (int) $v['stock'],
                        'is_default' => (bool) ($v['isDefault'] ?? false),
                    ]);
                }
            }
        });

        $this->logActivity($request, 'Product Updated', "Updated product: {$product->name}");

        return response()->json(['data' => $product->fresh('variants')->toApiArray()]);
    }

    public function productDestroy(Request $request, int $id): JsonResponse
    {
        $product = Product::find($id);
        if ($product) {
            $name = $product->name;
            $product->delete();
            $this->logActivity($request, 'Product Deleted', "Deleted product: {$name}");
        }

        return response()->json(null, 204);
    }

    public function productToggleVisibility(Request $request, int $id): JsonResponse
    {
        $product = Product::findOrFail($id);
        $product->status = $product->status === 'published' ? 'draft' : 'published';
        $product->save();
        $this->logActivity($request, 'Product Visibility Changed', "{$product->name} -> {$product->status}");

        return response()->json(['data' => $product->fresh('variants')->toApiArray()]);
    }

    public function categories(): JsonResponse
    {
        $rows = Category::withCount('products')->orderBy('sort_order')->orderBy('id')->get();

        return response()->json(['data' => $rows->map(fn (Category $c) => $c->toApiArray())->values()]);
    }

    public function categoryStore(Request $request): JsonResponse
    {
        $v = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'slug' => ['required', 'string', 'max:160', 'unique:categories,slug'],
            'description' => ['nullable', 'string'],
            'image' => ['nullable', 'string', 'max:500'],
            'sortOrder' => ['sometimes', 'integer'],
            'isActive' => ['sometimes', 'boolean'],
        ]);

        $cat = Category::create([
            'name' => $v['name'],
            'slug' => $v['slug'],
            'description' => $v['description'] ?? '',
            'image' => $v['image'] ?? '',
            'sort_order' => $v['sortOrder'] ?? 0,
            'is_active' => (bool) ($v['isActive'] ?? true),
        ]);
        $this->logActivity($request, 'Category Created', $cat->name);

        return response()->json(['data' => $cat->toApiArray()], 201);
    }

    public function categoryUpdate(Request $request, int $id): JsonResponse
    {
        $cat = Category::findOrFail($id);
        $data = $request->all();
        $cat->update([
            'name' => $data['name'] ?? $cat->name,
            'slug' => $data['slug'] ?? $cat->slug,
            'description' => $data['description'] ?? $cat->description,
            'image' => $data['image'] ?? $cat->image,
            'sort_order' => $data['sortOrder'] ?? $cat->sort_order,
            'is_active' => $data['isActive'] ?? $cat->is_active,
        ]);

        return response()->json(['data' => $cat->fresh()->toApiArray()]);
    }

    public function categoryDestroy(int $id): JsonResponse
    {
        Category::where('id', $id)->delete();

        return response()->json(null, 204);
    }

    public function categoryReorder(Request $request): JsonResponse
    {
        foreach ((array) $request->input('ids', []) as $i => $id) {
            Category::where('id', (int) $id)->update(['sort_order' => $i + 1]);
        }

        return response()->json(['message' => 'Reordered']);
    }

    public function orders(Request $request): JsonResponse
    {
        $query = Order::with('items')->orderByDesc('created_at');
        if ($status = $request->query('status')) {
            $query->where('fulfillment_status', $status);
        }
        if ($payStatus = $request->query('paymentStatus')) {
            $query->where('payment_status', $payStatus);
        }
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where('order_number', 'like', "%{$search}%");
        }
        $paginated = $query->paginate(max(1, min(100, (int) ($request->query('perPage') ?? 20))));

        return response()->json([
            'data' => collect($paginated->items())->map(fn (Order $o) => $o->toApiArray())->values(),
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function orderShow(int $id): JsonResponse
    {
        $order = Order::with('items')->find($id);
        if (! $order) {
            return response()->json(['message' => 'Order not found.'], 404);
        }

        return response()->json(['data' => $order->toApiArray()]);
    }

    public function orderUpdateStatus(Request $request, int $id): JsonResponse
    {
        $order = Order::with('items')->findOrFail($id);
        $v = $request->validate([
            'status' => ['required', 'string'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $history = $order->status_history ?? [];
        $history[] = [
            'fromStatus' => $order->fulfillment_status,
            'toStatus' => $v['status'],
            'timestamp' => now()->toIso8601String(),
            'note' => $v['note'] ?? null,
            'adminId' => (string) ($request->user()?->id ?? ''),
        ];

        $order->update([
            'fulfillment_status' => $v['status'],
            'status_history' => $history,
        ]);
        $this->logActivity($request, 'Order Status Updated', "{$order->order_number} -> {$v['status']}");

        return response()->json(['data' => $order->fresh('items')->toApiArray()]);
    }

    public function orderUpdatePaymentStatus(Request $request, int $id): JsonResponse
    {
        $order = Order::with('items')->findOrFail($id);
        $v = $request->validate(['status' => ['required', 'in:pending,paid,failed,refunded']]);
        $order->update(['payment_status' => $v['status']]);
        $this->logActivity($request, 'Payment Status Updated', "{$order->order_number} -> {$v['status']}");

        return response()->json(['data' => $order->fresh('items')->toApiArray()]);
    }

    public function orderUpdateRefundStatus(Request $request, int $id): JsonResponse
    {
        $order = Order::with('items')->findOrFail($id);
        $v = $request->validate([
            'status' => ['required', 'in:none,requested,processing,refunded'],
            'note' => ['nullable', 'string'],
        ]);
        $order->update(['refund_status' => $v['status'], 'refund_note' => $v['note'] ?? $order->refund_note]);

        return response()->json(['data' => $order->fresh('items')->toApiArray()]);
    }

    public function coupons(): JsonResponse
    {
        return response()->json(['data' => Coupon::orderByDesc('id')->get()->map(fn (Coupon $c) => $c->toApiArray())->values()]);
    }

    public function couponStore(Request $request): JsonResponse
    {
        $v = $request->validate([
            'code' => ['required', 'string', 'max:60', 'unique:coupons,code'],
            'discountType' => ['required', 'in:percentage,fixed'],
            'discountValue' => ['required', 'integer', 'min:1'],
            'minOrderPaise' => ['sometimes', 'integer', 'min:0'],
            'maxDiscountPaise' => ['nullable', 'integer', 'min:0'],
            'startDate' => ['required', 'date'],
            'expiryDate' => ['required', 'date'],
            'usageLimit' => ['sometimes', 'integer', 'min:1'],
            'isActive' => ['sometimes', 'boolean'],
        ]);

        $c = Coupon::create([
            'code' => strtoupper(trim($v['code'])),
            'discount_type' => $v['discountType'],
            'discount_value' => $v['discountValue'],
            'min_order_paise' => $v['minOrderPaise'] ?? 0,
            'max_discount_paise' => $v['maxDiscountPaise'] ?? null,
            'start_date' => $v['startDate'],
            'expiry_date' => $v['expiryDate'],
            'usage_limit' => $v['usageLimit'] ?? 100,
            'is_active' => (bool) ($v['isActive'] ?? true),
        ]);

        return response()->json(['data' => $c->toApiArray()], 201);
    }

    public function couponUpdate(Request $request, int $id): JsonResponse
    {
        $c = Coupon::findOrFail($id);
        $d = $request->all();
        $c->update([
            'code' => isset($d['code']) ? strtoupper(trim($d['code'])) : $c->code,
            'discount_type' => $d['discountType'] ?? $c->discount_type,
            'discount_value' => $d['discountValue'] ?? $c->discount_value,
            'min_order_paise' => $d['minOrderPaise'] ?? $c->min_order_paise,
            'max_discount_paise' => array_key_exists('maxDiscountPaise', $d) ? $d['maxDiscountPaise'] : $c->max_discount_paise,
            'start_date' => $d['startDate'] ?? $c->start_date,
            'expiry_date' => $d['expiryDate'] ?? $c->expiry_date,
            'usage_limit' => $d['usageLimit'] ?? $c->usage_limit,
            'is_active' => $d['isActive'] ?? $c->is_active,
        ]);

        return response()->json(['data' => $c->fresh()->toApiArray()]);
    }

    public function couponDestroy(int $id): JsonResponse
    {
        Coupon::where('id', $id)->delete();

        return response()->json(null, 204);
    }

    public function banners(Request $request): JsonResponse
    {
        $query = Banner::orderBy('sort_order')->orderBy('id');
        if ($placement = $request->query('placement')) {
            $query->where('placement', $placement);
        }

        return response()->json(['data' => $query->get()->map(fn (Banner $b) => $b->toApiArray())->values()]);
    }

    public function bannerStore(Request $request): JsonResponse
    {
        $request->validate([
            'title' => ['nullable', 'string', 'max:191'],
            'heading' => ['nullable', 'string', 'max:191'],
            'placement' => ['nullable', 'in:banner_1,banner_2'],
            'media_type' => ['nullable', 'in:image,video'],
            'mediaType' => ['nullable', 'in:image,video'],
            'duration_seconds' => ['nullable', 'integer', 'min:2', 'max:120'],
            'durationSeconds' => ['nullable', 'integer', 'min:2', 'max:120'],
            'duration' => ['nullable', 'integer', 'min:2', 'max:120'],
        ]);

        $d = $request->all();
        $warnings = [];

        $mediaType = $d['mediaType'] ?? $d['media_type'] ?? 'image';
        $desktopPath = $this->resolveBannerMediaField($request, ['desktop_image', 'desktopImage', 'desktopImagePath'], true, 'desktop', $warnings);
        $mobilePath = $this->resolveBannerMediaField($request, ['mobile_image', 'mobileImage', 'mobileImagePath'], true, 'mobile', $warnings);
        $posterPath = $this->resolveBannerMediaField($request, ['poster_image', 'posterImage'], true, 'desktop', $warnings);
        $videoPath = $this->resolveBannerMediaField($request, ['video', 'video_file', 'video_url', 'videoUrl'], false, null, $warnings);

        if (! $desktopPath) {
            $desktopPath = $posterPath ?: '/assets/banners/campaign-brand-hero-desktop.webp';
        }
        if (! $mobilePath) {
            $mobilePath = $desktopPath;
        }

        $b = Banner::create([
            'placement' => $d['placement'] ?? 'banner_1',
            'media_type' => $mediaType,
            'title' => trim((string) ($d['title'] ?? $d['heading'] ?? '')),
            'subheading' => trim((string) ($d['subheading'] ?? '')),
            'subtitle' => trim((string) ($d['subtitle'] ?? '')),
            'description' => trim((string) ($d['description'] ?? '')),
            'desktop_image' => $desktopPath,
            'mobile_image' => $mobilePath,
            'video_url' => $videoPath,
            'poster_image' => $posterPath,
            'focal_point' => $d['focalPoint'] ?? $d['focal_point'] ?? 'center center',
            'index_caption' => $d['indexCaption'] ?? $d['index_caption'] ?? null,
            'button_text' => array_key_exists('buttonText', $d) || array_key_exists('button_text', $d) || array_key_exists('cta_text', $d)
                ? trim((string) ($d['buttonText'] ?? $d['button_text'] ?? $d['cta_text'] ?? ''))
                : '',
            'button_link' => trim((string) ($d['buttonLink'] ?? $d['button_link'] ?? $d['cta_url'] ?? '')) ?: '/shop',
            'secondary_button_text' => $d['secondaryButtonText'] ?? $d['secondary_button_text'] ?? null,
            'secondary_button_link' => $d['secondaryButtonLink'] ?? $d['secondary_button_link'] ?? null,
            'sort_order' => (int) ($d['sortOrder'] ?? $d['sort_order'] ?? 1),
            'duration_seconds' => max(2, min(120, (int) ($d['durationSeconds'] ?? $d['duration_seconds'] ?? $d['duration'] ?? 7))),
            'is_active' => $this->parseBool($d['isActive'] ?? $d['is_active'] ?? $d['active'] ?? true, true),
            'start_date' => $d['startDate'] ?? $d['start_date'] ?? null,
            'end_date' => $d['endDate'] ?? $d['end_date'] ?? null,
        ]);

        $this->logActivity($request, 'Banner Created', "Created banner '{$b->title}' ({$b->placement})");

        $payload = ['data' => $b->toApiArray()];
        if ($warnings !== []) {
            $payload['warnings'] = $warnings;
        }

        return response()->json($payload, 201);
    }

    public function bannerUpdate(Request $request, int $id): JsonResponse
    {
        $b = Banner::findOrFail($id);
        $d = $request->all();
        $warnings = [];
        $oldPaths = [$b->desktop_image, $b->mobile_image, $b->poster_image, $b->video_url];

        $newDesktop = $b->desktop_image;
        if ($this->hasAnyInputOrFile($request, ['desktop_image', 'desktopImage', 'desktopImagePath'])) {
            $resolved = $this->resolveBannerMediaField($request, ['desktop_image', 'desktopImage', 'desktopImagePath'], true, 'desktop', $warnings);
            if ($resolved !== null) {
                $newDesktop = $resolved;
            }
        }

        $newMobile = $b->mobile_image;
        if ($this->hasAnyInputOrFile($request, ['mobile_image', 'mobileImage', 'mobileImagePath'])) {
            $resolved = $this->resolveBannerMediaField($request, ['mobile_image', 'mobileImage', 'mobileImagePath'], true, 'mobile', $warnings);
            if ($resolved !== null) {
                $newMobile = $resolved;
            }
        }

        $newPoster = $b->poster_image;
        if ($this->hasAnyInputOrFile($request, ['poster_image', 'posterImage'])) {
            $newPoster = $this->resolveBannerMediaField($request, ['poster_image', 'posterImage'], true, 'desktop', $warnings);
        }

        $newVideo = $b->video_url;
        if ($this->hasAnyInputOrFile($request, ['video', 'video_file', 'video_url', 'videoUrl'])) {
            $newVideo = $this->resolveBannerMediaField($request, ['video', 'video_file', 'video_url', 'videoUrl'], false, null, $warnings);
        }

        $b->update([
            'placement' => $d['placement'] ?? $b->placement,
            'media_type' => $d['mediaType'] ?? $d['media_type'] ?? $b->media_type,
            'title' => array_key_exists('title', $d)
                ? trim((string) ($d['title'] ?? ''))
                : (array_key_exists('heading', $d) ? trim((string) ($d['heading'] ?? '')) : $b->title),
            'subheading' => array_key_exists('subheading', $d) ? (string) ($d['subheading'] ?? '') : $b->subheading,
            'subtitle' => array_key_exists('subtitle', $d) ? (string) ($d['subtitle'] ?? '') : $b->subtitle,
            'description' => array_key_exists('description', $d) ? (string) ($d['description'] ?? '') : $b->description,
            'desktop_image' => $newDesktop,
            'mobile_image' => $newMobile,
            'video_url' => $newVideo,
            'poster_image' => $newPoster,
            'focal_point' => $d['focalPoint'] ?? $d['focal_point'] ?? $b->focal_point ?? 'center center',
            'index_caption' => array_key_exists('indexCaption', $d) ? $d['indexCaption'] : ($d['index_caption'] ?? $b->index_caption),
            'button_text' => array_key_exists('buttonText', $d)
                ? trim((string) ($d['buttonText'] ?? ''))
                : (array_key_exists('button_text', $d)
                    ? trim((string) ($d['button_text'] ?? ''))
                    : (array_key_exists('cta_text', $d) ? trim((string) ($d['cta_text'] ?? '')) : ($b->button_text ?? ''))),
            'button_link' => array_key_exists('buttonLink', $d) || array_key_exists('button_link', $d) || array_key_exists('cta_url', $d)
                ? (trim((string) ($d['buttonLink'] ?? $d['button_link'] ?? $d['cta_url'] ?? '')) ?: '/shop')
                : $b->button_link,
            'secondary_button_text' => array_key_exists('secondaryButtonText', $d) ? $d['secondaryButtonText'] : ($d['secondary_button_text'] ?? $b->secondary_button_text),
            'secondary_button_link' => array_key_exists('secondaryButtonLink', $d) ? $d['secondaryButtonLink'] : ($d['secondary_button_link'] ?? $b->secondary_button_link),
            'sort_order' => isset($d['sortOrder']) ? (int) $d['sortOrder'] : (isset($d['sort_order']) ? (int) $d['sort_order'] : $b->sort_order),
            'duration_seconds' => isset($d['durationSeconds']) ? max(2, min(120, (int) $d['durationSeconds'])) : (isset($d['duration_seconds']) ? max(2, min(120, (int) $d['duration_seconds'])) : (isset($d['duration']) ? max(2, min(120, (int) $d['duration'])) : ($b->duration_seconds ?? 7))),
            'is_active' => $this->hasAnyInputOrFile($request, ['isActive', 'is_active', 'active'])
                ? $this->parseBool($d['isActive'] ?? $d['is_active'] ?? $d['active'], $b->is_active)
                : $b->is_active,
            'start_date' => array_key_exists('startDate', $d) ? $d['startDate'] : ($d['start_date'] ?? $b->start_date),
            'end_date' => array_key_exists('endDate', $d) ? $d['endDate'] : ($d['end_date'] ?? $b->end_date),
        ]);

        // Clean up replaced storage files only after DB update succeeds and only if unreferenced elsewhere
        $replacedPaths = array_diff(array_filter($oldPaths), [$newDesktop, $newMobile, $newPoster, $newVideo]);
        $this->deleteUnusedBannerFiles(array_values($replacedPaths));

        $this->logActivity($request, 'Banner Updated', "Updated banner '{$b->title}'");

        $payload = ['data' => $b->fresh()->toApiArray()];
        if ($warnings !== []) {
            $payload['warnings'] = $warnings;
        }

        return response()->json($payload);
    }

    public function bannerDestroy(int $id): JsonResponse
    {
        $b = Banner::find($id);
        if (! $b) {
            return response()->json(null, 204);
        }

        $oldPaths = array_filter([$b->desktop_image, $b->mobile_image, $b->poster_image, $b->video_url]);
        $b->delete();
        $this->deleteUnusedBannerFiles($oldPaths);

        return response()->json(null, 204);
    }

    public function bannerReorder(Request $request): JsonResponse
    {
        foreach ((array) $request->input('ids', []) as $i => $id) {
            Banner::where('id', (int) $id)->update(['sort_order' => $i + 1]);
        }

        return response()->json(['message' => 'Reordered']);
    }

    public function announcements(): JsonResponse
    {
        return response()->json(['data' => Announcement::orderBy('sort_order')->get()->map(fn (Announcement $a) => $a->toApiArray())->values()]);
    }

    public function announcementStore(Request $request): JsonResponse
    {
        $a = Announcement::create([
            'text' => $request->input('text'),
            'is_active' => (bool) $request->input('isActive', true),
            'sort_order' => (int) $request->input('sortOrder', 1),
        ]);

        return response()->json(['data' => $a->toApiArray()], 201);
    }

    public function announcementUpdate(Request $request, int $id): JsonResponse
    {
        $a = Announcement::findOrFail($id);
        $a->update([
            'text' => $request->input('text', $a->text),
            'is_active' => $request->input('isActive', $a->is_active),
            'sort_order' => $request->input('sortOrder', $a->sort_order),
        ]);

        return response()->json(['data' => $a->fresh()->toApiArray()]);
    }

    public function announcementDestroy(int $id): JsonResponse
    {
        Announcement::where('id', $id)->delete();

        return response()->json(null, 204);
    }

    public function sectionUpdate(Request $request, int $id): JsonResponse
    {
        $s = HomepageSection::findOrFail($id);
        $s->update([
            'title' => $request->input('title', $s->title),
            'subtitle' => $request->input('subtitle', $s->subtitle),
            'is_visible' => $request->input('isVisible', $s->is_visible),
            'sort_order' => $request->input('sortOrder', $s->sort_order),
            'data' => $request->input('data', $s->data),
        ]);

        return response()->json(['data' => $s->fresh()->toApiArray()]);
    }

    public function sectionReorder(Request $request): JsonResponse
    {
        foreach ((array) $request->input('ids', []) as $i => $id) {
            HomepageSection::where('id', (int) $id)->update(['sort_order' => $i + 1]);
        }

        return response()->json(['message' => 'Reordered']);
    }

    public function faqs(): JsonResponse
    {
        return response()->json(['data' => Faq::orderBy('sort_order')->get()->map(fn (Faq $f) => $f->toApiArray())->values()]);
    }

    public function faqStore(Request $request): JsonResponse
    {
        $f = Faq::create([
            'question' => $request->input('question'),
            'answer' => $request->input('answer'),
            'sort_order' => (int) $request->input('sortOrder', 1),
            'is_active' => (bool) $request->input('isActive', true),
        ]);

        return response()->json(['data' => $f->toApiArray()], 201);
    }

    public function faqUpdate(Request $request, int $id): JsonResponse
    {
        $f = Faq::findOrFail($id);
        $f->update([
            'question' => $request->input('question', $f->question),
            'answer' => $request->input('answer', $f->answer),
            'sort_order' => $request->input('sortOrder', $f->sort_order),
            'is_active' => $request->input('isActive', $f->is_active),
        ]);

        return response()->json(['data' => $f->fresh()->toApiArray()]);
    }

    public function faqDestroy(int $id): JsonResponse
    {
        Faq::where('id', $id)->delete();

        return response()->json(null, 204);
    }

    public function policies(): JsonResponse
    {
        return response()->json(['data' => PolicyPage::orderBy('id')->get()->map(fn (PolicyPage $p) => $p->toApiArray())->values()]);
    }

    public function policyUpdate(Request $request, string $slug): JsonResponse
    {
        $p = PolicyPage::where('slug', $slug)->firstOrFail();
        $p->update([
            'title' => $request->input('title', $p->title),
            'content' => $request->input('content', $p->content),
        ]);

        return response()->json(['data' => $p->fresh()->toApiArray()]);
    }

    public function brandUpdate(Request $request): JsonResponse
    {
        $s = SiteSetting::firstOrFail();
        $current = $s->brand_content ?? [];
        $s->update(['brand_content' => array_merge($current, $request->all())]);

        return response()->json(['data' => $s->fresh()->brand_content]);
    }

    public function customers(Request $request): JsonResponse
    {
        $query = Customer::with(['addresses', 'socialAccounts'])->orderByDesc('created_at');
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where('name', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%")
                ->orWhere('phone', 'like', "%{$search}%");
        }
        $paginated = $query->paginate(max(1, min(100, (int) ($request->query('perPage') ?? 20))));

        return response()->json([
            'data' => collect($paginated->items())->map(fn (Customer $c) => $c->toApiArray())->values(),
            'meta' => [
                'currentPage' => $paginated->currentPage(),
                'lastPage' => $paginated->lastPage(),
                'perPage' => $paginated->perPage(),
                'total' => $paginated->total(),
            ],
        ]);
    }

    public function customerShow(int $id): JsonResponse
    {
        $customer = Customer::with(['addresses', 'socialAccounts'])->find($id);
        if (! $customer) {
            return response()->json(['message' => 'Customer not found.'], 404);
        }

        return response()->json(['data' => $customer->toApiArray()]);
    }

    public function settingsUpdate(Request $request): JsonResponse
    {
        $s = SiteSetting::firstOrFail();
        $d = $request->all();
        $s->update([
            'business_name' => $d['businessName'] ?? $s->business_name,
            'business_email' => $d['businessEmail'] ?? $s->business_email,
            'business_phone' => $d['businessPhone'] ?? $s->business_phone,
            'business_address' => $d['businessAddress'] ?? $s->business_address,
            'logo_url' => $d['logoUrl'] ?? $s->logo_url,
            'shipping_charge_paise' => $d['shippingChargePaise'] ?? $s->shipping_charge_paise,
            'free_shipping_threshold_paise' => $d['freeShippingThresholdPaise'] ?? $s->free_shipping_threshold_paise,
            'cod_available' => $d['codAvailable'] ?? $s->cod_available,
            'cod_charge_paise' => $d['codChargePaise'] ?? $s->cod_charge_paise,
            'promo_text' => $d['promoText'] ?? $s->promo_text,
            'announcement_enabled' => $d['announcementEnabled'] ?? $s->announcement_enabled,
        ]);

        Cache::forget('site_settings:shipping');

        return response()->json(['data' => $s->fresh()->toApiArray()]);
    }

    public function mediaUpload(Request $request): JsonResponse
    {
        $request->validate([
            'file' => ['required', 'file', 'max:30720'],
            'folder' => ['nullable', 'string', 'in:banners,products,categories,brand,uploads'],
            'target' => ['nullable', 'string', 'in:desktop,mobile,poster'],
        ]);

        /** @var UploadedFile $file */
        $file = $request->file('file');
        $folder = (string) $request->input('folder', 'uploads');
        $target = $request->input('target');

        $mime = strtolower((string) $file->getMimeType());
        $isVideo = str_starts_with($mime, 'video/') || in_array(strtolower($file->getClientOriginalExtension()), ['mp4', 'webm', 'mov'], true);

        if ($isVideo) {
            $meta = $this->validateSafeVideoUpload($file);
            $warning = null;
        } else {
            $meta = $this->validateSafeImageUpload($file, 'file');
            $warning = $this->buildBannerDimensionWarning($meta['width'], $meta['height'], $target);
        }

        $safeFolder = in_array($folder, ['banners', 'products', 'categories', 'brand', 'uploads'], true) ? $folder : 'uploads';
        $path = Storage::disk('public')->putFile($safeFolder, $file);
        $url = Banner::resolveMediaUrl($path);

        return response()->json([
            'data' => [
                'path' => $path,
                'url' => $url,
                'width' => $meta['width'] ?? null,
                'height' => $meta['height'] ?? null,
                'mimeType' => $meta['mime'],
                'sizeBytes' => $meta['sizeBytes'],
                'dimensionWarning' => $warning,
            ],
        ], 201);
    }

    public function mediaDelete(Request $request): JsonResponse
    {
        $raw = (string) $request->input('url', '');
        if ($raw === '') {
            return response()->json(null, 204);
        }

        try {
            $normalized = Banner::normalizeStoredPath($raw, 'url');
        } catch (ValidationException) {
            return response()->json(null, 204);
        }

        if ($normalized && Banner::isManagedPublicStoragePath($normalized)) {
            $this->deleteUnusedBannerFiles([$normalized]);
        }

        return response()->json(null, 204);
    }

    private function parseBool(mixed $value, bool $default = true): bool
    {
        if (is_bool($value)) {
            return $value;
        }
        if (is_string($value)) {
            $parsed = filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);

            return $parsed ?? $default;
        }
        if (is_int($value)) {
            return $value !== 0;
        }

        return $default;
    }

    private function hasAnyInputOrFile(Request $request, array $keys): bool
    {
        foreach ($keys as $k) {
            if ($request->hasFile($k) || $request->exists($k)) {
                return true;
            }
        }

        return false;
    }

    private function resolveBannerMediaField(
        Request $request,
        array $keys,
        bool $isImage,
        ?string $target,
        array &$warnings
    ): ?string {
        foreach ($keys as $key) {
            if ($request->hasFile($key)) {
                /** @var UploadedFile $file */
                $file = $request->file($key);
                if ($isImage) {
                    $meta = $this->validateSafeImageUpload($file, $key);
                    $warn = $this->buildBannerDimensionWarning($meta['width'], $meta['height'], $target);
                    if ($warn !== null) {
                        $warnings[$target ?? $key] = $warn;
                    }
                } else {
                    $this->validateSafeVideoUpload($file, $key);
                }

                return Storage::disk('public')->putFile('banners', $file);
            }
        }

        foreach ($keys as $key) {
            if ($request->exists($key)) {
                $val = $request->input($key);
                if ($val === null || $val === '') {
                    return null;
                }

                return Banner::normalizeStoredPath((string) $val, $key);
            }
        }

        return null;
    }

    private function validateSafeImageUpload(UploadedFile $file, string $field = 'file'): array
    {
        if (! $file->isValid()) {
            throw ValidationException::withMessages([$field => ['Uploaded image file is corrupt or incomplete.']]);
        }

        if ($file->getSize() > 10 * 1024 * 1024) {
            throw ValidationException::withMessages([$field => ['Image file size must not exceed 10 MB.']]);
        }

        $ext = strtolower($file->getClientOriginalExtension());
        if (! in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true)) {
            throw ValidationException::withMessages([$field => ['Only JPEG, JPG, PNG, and WebP images are accepted.']]);
        }

        $realPath = $file->getRealPath();
        $head = $realPath ? (string) @file_get_contents($realPath, false, null, 0, 4096) : '';
        $lowerHead = strtolower($head);
        if (
            str_contains($lowerHead, '<?php') ||
            str_contains($lowerHead, '<?=') ||
            str_contains($lowerHead, '<script') ||
            str_contains($lowerHead, '<html') ||
            str_contains($lowerHead, '<!doctype') ||
            str_contains($lowerHead, '<svg') ||
            str_starts_with($head, "\x7fELF") ||
            str_starts_with($head, 'MZ')
        ) {
            throw ValidationException::withMessages([$field => ['Unsafe executable, HTML, PHP, or script content rejected.']]);
        }

        $info = $realPath ? @getimagesize($realPath) : false;
        if (! is_array($info) || empty($info[0]) || empty($info[1]) || ! in_array($info[2], [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) {
            throw ValidationException::withMessages([$field => ['File failed image header & dimension verification. Please upload a valid JPEG, PNG, or WebP file.']]);
        }

        $mime = strtolower((string) ($info['mime'] ?? $file->getMimeType()));
        if (! in_array($mime, ['image/jpeg', 'image/png', 'image/webp'], true)) {
            throw ValidationException::withMessages([$field => ["Unsupported image MIME type ({$mime})."]]);
        }

        return [
            'width' => (int) $info[0],
            'height' => (int) $info[1],
            'mime' => $mime,
            'sizeBytes' => (int) $file->getSize(),
        ];
    }

    private function validateSafeVideoUpload(UploadedFile $file, string $field = 'file'): array
    {
        if (! $file->isValid()) {
            throw ValidationException::withMessages([$field => ['Uploaded video file is corrupt or incomplete.']]);
        }

        if ($file->getSize() > 30 * 1024 * 1024) {
            throw ValidationException::withMessages([$field => ['Video file size must not exceed 30 MB.']]);
        }

        $ext = strtolower($file->getClientOriginalExtension());
        $mime = strtolower((string) $file->getMimeType());
        if (! in_array($ext, ['mp4', 'webm', 'mov'], true) || ! in_array($mime, ['video/mp4', 'video/webm', 'video/quicktime'], true)) {
            throw ValidationException::withMessages([$field => ['Only MP4, WebM, and MOV video files up to 30 MB are accepted.']]);
        }

        return [
            'mime' => $mime,
            'sizeBytes' => (int) $file->getSize(),
        ];
    }

    private function buildBannerDimensionWarning(int $width, int $height, ?string $target): ?string
    {
        if ($target === null || $height <= 0 || $width <= 0) {
            return null;
        }

        $ratio = $width / $height;
        if ($target === 'desktop') {
            if ($width < 800 || $height < 350) {
                return "Desktop image is {$width}×{$height}px, which is smaller than the recommended 1472×640px resolution and may appear soft on large screens.";
            }
            if ($ratio < 1.35 || $ratio > 3.40) {
                return sprintf(
                    'Desktop image is %d×%dpx (aspect %.2f:1). Recommended desktop ratio is 1472×640px (2.30:1); edges will be cropped cleanly with object-fit: cover.',
                    $width,
                    $height,
                    $ratio
                );
            }
        } elseif ($target === 'mobile') {
            if ($width < 400 || $height < 420) {
                return "Mobile image is {$width}×{$height}px, which is smaller than the recommended 750×800px size.";
            }
            if ($ratio < 0.50 || $ratio > 1.45) {
                return sprintf(
                    'Mobile image is %d×%dpx (aspect %.2f:1). Recommended mobile portrait size is 750×800px (0.94:1); edges will be cropped cleanly with object-fit: cover.',
                    $width,
                    $height,
                    $ratio
                );
            }
        }

        return null;
    }

    private function deleteUnusedBannerFiles(array $candidatePaths): void
    {
        $checked = [];
        foreach ($candidatePaths as $raw) {
            $normalized = ltrim(Str::after((string) $raw, '/storage/'), '/');
            if ($normalized === '' || isset($checked[$normalized]) || ! Banner::isManagedPublicStoragePath($normalized)) {
                continue;
            }
            $checked[$normalized] = true;
            $withPrefix = '/storage/'.$normalized;

            $stillInBanners = Banner::query()
                ->where(function ($q) use ($normalized, $withPrefix) {
                    $q->whereIn('desktop_image', [$normalized, $withPrefix])
                        ->orWhereIn('mobile_image', [$normalized, $withPrefix])
                        ->orWhereIn('poster_image', [$normalized, $withPrefix])
                        ->orWhereIn('video_url', [$normalized, $withPrefix]);
                })
                ->exists();

            $stillInReviews = ReviewMedia::query()
                ->whereIn('file_path', [$normalized, $withPrefix])
                ->orWhereIn('thumbnail_path', [$normalized, $withPrefix])
                ->exists();

            if (! $stillInBanners && ! $stillInReviews) {
                Storage::disk('public')->delete($normalized);
            }
        }
    }
}
