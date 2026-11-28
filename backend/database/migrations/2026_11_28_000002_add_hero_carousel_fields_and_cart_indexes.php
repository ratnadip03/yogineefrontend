<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. Add hero/carousel media lifecycle & crop controls to banners
        Schema::table('banners', function (Blueprint $table) {
            $table->unsignedInteger('duration_seconds')->default(7)->after('is_active');
            $table->string('focal_point', 40)->default('center center')->after('poster_image');
            $table->string('index_caption', 80)->nullable()->after('focal_point');
        });

        // Normalize legacy Banner 1 record (#1) without duplicating or touching uploaded media
        $legacyHero = DB::table('banners')->where('id', 1)->where('placement', 'banner_1')->first();
        if ($legacyHero && empty($legacyHero->description)) {
            DB::table('banners')->where('id', 1)->update([
                'subheading' => $legacyHero->subheading ?: 'THE ART OF EVERYDAY AYURVEDA',
                'description' => $legacyHero->subtitle ?: 'Discover thoughtful Ayurvedic care for your hair, your wellbeing, and the moments in between.',
                'subtitle' => "Nature's wisdom. Your ritual.",
                'index_caption' => 'NATURE MEETS NURTURE',
            ]);
        }

        // 2. Add variant_key & high-efficiency composite unique constraint / indexes for cart_items
        Schema::table('cart_items', function (Blueprint $table) {
            $table->unsignedBigInteger('variant_key')->default(0)->after('variant_id');
        });

        // Backfill variant_key cleanly
        DB::statement('UPDATE cart_items SET variant_key = COALESCE(variant_id, 0)');

        // Deduplicate any pre-existing null-variant duplicate rows before creating unique constraint
        $dups = DB::table('cart_items')
            ->select('cart_id', 'product_id', 'variant_key', DB::raw('MIN(id) as keep_id'), DB::raw('SUM(quantity) as total_qty'))
            ->groupBy('cart_id', 'product_id', 'variant_key')
            ->havingRaw('COUNT(*) > 1')
            ->get();

        foreach ($dups as $dup) {
            DB::table('cart_items')->where('id', $dup->keep_id)->update(['quantity' => min(50, (int) $dup->total_qty)]);
            DB::table('cart_items')
                ->where('cart_id', $dup->cart_id)
                ->where('product_id', $dup->product_id)
                ->where('variant_key', $dup->variant_key)
                ->where('id', '!=', $dup->keep_id)
                ->delete();
        }

        Schema::table('cart_items', function (Blueprint $table) {
            $table->unique(['cart_id', 'product_id', 'variant_key'], 'cart_items_cart_prod_varkey_unique');
        });
    }

    public function down(): void
    {
        Schema::table('cart_items', function (Blueprint $table) {
            $table->dropUnique('cart_items_cart_prod_varkey_unique');
            $table->dropColumn('variant_key');
        });

        Schema::table('banners', function (Blueprint $table) {
            $table->dropColumn(['duration_seconds', 'focal_point', 'index_caption']);
        });
    }
};
