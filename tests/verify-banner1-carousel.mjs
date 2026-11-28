import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const APP_URL = 'http://localhost:5173';
const OUT_DIR =
  'C:/Users/Ramchandra/.gemini/antigravity/brain/68033bdf-cb49-49e9-9eaa-f2cf1ba2bdb5/screenshots/banner1-carousel';

fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  try {
    console.log('--- 1. Verifying Storefront Banner 1 Multi-Slide Carousel & Real Assets ---');
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    await page.goto(APP_URL, { waitUntil: 'networkidle' });

    const initialInfo = await page.evaluate(() => {
      const hero = document.querySelector('.hero');
      const slides = Array.from(document.querySelectorAll('.hero-slide'));
      const imgs = slides.map((s) => {
        const im = s.querySelector('img');
        return im ? { src: im.getAttribute('src'), complete: im.complete, naturalWidth: im.naturalWidth } : null;
      });
      const dots = document.querySelectorAll('.hero-controls-bar .slider-dot');
      return {
        heroHeight: hero ? Math.round(hero.getBoundingClientRect().height) : 0,
        slideCount: slides.length,
        dotCount: dots.length,
        imgs,
      };
    });

    console.log('  Initial storefront hero info:', initialInfo);
    assert.strictEqual(initialInfo.heroHeight, 900, 'Full 100svh hero height must remain 900px at 1440x900');
    assert.ok(initialInfo.slideCount >= 4, `Expected >=4 active Banner 1 slides, got ${initialInfo.slideCount}`);
    assert.strictEqual(initialInfo.dotCount, initialInfo.slideCount, 'Dot count must equal slide count');
    for (const im of initialInfo.imgs) {
      assert.ok(im && im.src, 'Every slide must have an image src');
      assert.ok(!im.src.includes('horizons-hero.png'), `No generic horizons-hero.png allowed! Found: ${im.src}`);
      assert.strictEqual(im.complete, true, `Image ${im.src} failed to complete loading`);
      assert.ok(im.naturalWidth >= 1000, `Expected high-res desktop creative for ${im.src}, got width=${im.naturalWidth}`);
    }

    // Capture all 4 slides via dot pagination indicators & assert hero dimensions stay unchanged
    for (let i = 0; i < initialInfo.slideCount; i++) {
      await page.locator('.hero-controls-bar .slider-dot').nth(i).click();
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(i === 0 ? 350 : 950); // wait for 0.85s opacity fade transition
      const slideMeta = await page.evaluate(() => {
        const activeSlide = document.querySelector('.hero-slide.is-active');
        const link = activeSlide?.querySelector('.hero-media-link');
        const dots = Array.from(document.querySelectorAll('.hero-controls-bar .slider-dot'));
        return {
          h: Math.round(document.querySelector('.hero').getBoundingClientRect().height),
          activeDot: dots.findIndex((d) => d.classList.contains('active')),
          href: link?.getAttribute('href'),
          hasOverlayText: Boolean(document.querySelector('.hero-copy, .hero-shade, .hero-scroll, .hero-index')),
        };
      });
      assert.strictEqual(slideMeta.h, 900, `Hero height must stay unchanged at 900px on slide ${i + 1}`);
      assert.strictEqual(slideMeta.activeDot, i, `Expected dot ${i + 1} active`);
      assert.strictEqual(slideMeta.hasOverlayText, false, 'Banner 1 must have no overlaid text');
      assert.ok(Boolean(slideMeta.href), `Slide ${i + 1} must have clickable redirect link`);
      await page.screenshot({ path: path.join(OUT_DIR, `slide-${i + 1}-1440x900.png`), fullPage: false });
      console.log(`  ✓ Captured Clickable Image Slide ${i + 1} -> ${slideMeta.href}`);
    }

    await context.close();

    console.log('\n--- 2. Testing Admin Banners Reorder & Deactivate/Activate Flow ---');
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();
    await adminPage.goto(`${APP_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.fill('input[name="identifier"]', 'admin@yogineehealthcare.com');
    await adminPage.fill('input[name="password"]', 'Admin@123456');
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL((url) => url.pathname.startsWith('/admin') && !url.pathname.includes('login'), {
      timeout: 10000,
    });

    await adminPage.goto(`${APP_URL}/admin/banners`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('text=Active Slides:', { timeout: 5000 });
    await adminPage.screenshot({ path: path.join(OUT_DIR, 'admin-banners-multi.png'), fullPage: false });

    // Deactivate last slide (Slide 4)
    const deactivateButtons = adminPage.getByRole('button', { name: 'Deactivate', exact: true });
    const beforeActiveCount = await deactivateButtons.count();
    assert.ok(beforeActiveCount >= 4, `Expected >=4 active slides in Admin, found ${beforeActiveCount}`);

    await deactivateButtons.last().click();
    await adminPage.waitForTimeout(600);

    // Check storefront now shows 1 fewer slide
    const checkPage = await adminCtx.newPage();
    await checkPage.goto(APP_URL, { waitUntil: 'networkidle' });
    const afterDeactivateCount = await checkPage.locator('.hero-slide').count();
    assert.strictEqual(
      afterDeactivateCount,
      beforeActiveCount - 1,
      `Expected ${beforeActiveCount - 1} active slides after deactivation, got ${afterDeactivateCount}`,
    );
    console.log(`  ✓ Deactivating Slide 4 reduced public storefront slides (${beforeActiveCount} -> ${afterDeactivateCount}).`);

    // Re-activate Slide 4 to restore initial state cleanly
    await adminPage.bringToFront();
    await Promise.all([
      adminPage.waitForResponse((r) => r.url().includes('/api/v1/admin/banners/') && r.request().method() === 'PATCH'),
      adminPage.getByRole('button', { name: 'Activate', exact: true }).first().click(),
    ]);
    await adminPage.waitForTimeout(400);
    await checkPage.reload({ waitUntil: 'networkidle' });
    const afterReactivateCount = await checkPage.locator('.hero-slide').count();
    assert.strictEqual(afterReactivateCount, beforeActiveCount, 'Reactivating must restore all slides');
    console.log(`  ✓ Re-activating restored public storefront slides (${afterReactivateCount}).`);

    // Reorder Slide 1 down (swap 1 & 2), verify storefront slide 1 caption swaps, then swap back
    const origFirstRes = await checkPage.evaluate(async () => {
      const r = await fetch('/api/v1/banners?placement=banner_1');
      return (await r.json()).data[0].id;
    });
    await adminPage.bringToFront();
    await Promise.all([
      adminPage.waitForResponse((r) => r.url().includes('/api/v1/admin/banners/reorder') && r.ok()),
      adminPage.locator('button[title="Move slide down"]').first().click(),
    ]);
    await adminPage.waitForTimeout(500);
    const swappedFirstRes = await checkPage.evaluate(async () => {
      const r = await fetch('/api/v1/banners?placement=banner_1');
      return (await r.json()).data[0].id;
    });
    assert.notStrictEqual(swappedFirstRes, origFirstRes, 'Admin reorder must change API slide order');
    console.log(`  ✓ Reordering swapped first slide ID (${origFirstRes} -> ${swappedFirstRes}).`);

    // Restore original order
    await Promise.all([
      adminPage.waitForResponse((r) => r.url().includes('/api/v1/admin/banners/reorder') && r.ok()),
      adminPage.locator('button[title="Move slide down"]').first().click(),
    ]);
    await adminPage.waitForTimeout(500);
    const restoredFirstRes = await checkPage.evaluate(async () => {
      const r = await fetch('/api/v1/banners?placement=banner_1');
      return (await r.json()).data[0].id;
    });
    assert.strictEqual(restoredFirstRes, origFirstRes, 'Restored original slide 1 order cleanly');
    console.log('  ✓ Restored original slide order cleanly.');

    await adminCtx.close();
    console.log('\n✓ ALL BANNER 1 MULTI-SLIDE CAMPAIGN & ADMIN TESTS PASSED!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Banner 1 verification failed:', err);
  process.exit(1);
});
