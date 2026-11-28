import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const APP_URL = 'http://localhost:5173';
const BANNERS_STORAGE_DIR = 'E:/Projects/yoginee-healthcare/backend/storage/app/public/banners';
const FIXTURE_DIR = 'C:/Users/Ramchandra/.gemini/antigravity/brain/68033bdf-cb49-49e9-9eaa-f2cf1ba2bdb5/scratch/upload-fixtures';
const SHOT_DIR = 'C:/Users/Ramchandra/.gemini/antigravity/brain/68033bdf-cb49-49e9-9eaa-f2cf1ba2bdb5/screenshots/banner-upload';

fs.mkdirSync(FIXTURE_DIR, { recursive: true });
fs.mkdirSync(SHOT_DIR, { recursive: true });

async function generateJpegFixture(browser, filename, width, height, bgHex) {
  const outPath = path.join(FIXTURE_DIR, filename);
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  await page.setContent(`
    <html>
      <body style="margin:0;width:100vw;height:100vh;background:linear-gradient(135deg, ${bgHex}, #13110e);display:flex;align-items:center;justify-content:center;color:#FAF7F2;font-family:Georgia,serif;">
        <div style="text-align:center;">
          <div style="font-size:14px;letter-spacing:0.25em;color:#C9A86A;margin-bottom:10px;">YOGINEE HEALTHCARE</div>
          <div style="font-size:44px;">Ayurvedic Test Banner ${width}×${height}</div>
        </div>
      </body>
    </html>
  `);
  await page.screenshot({ path: outPath, type: 'jpeg', quality: 90 });
  await ctx.close();
  return outPath;
}

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const desktopJpg = await generateJpegFixture(browser, 'test-desktop-1472x640.jpg', 1472, 640, '#2B2219');
  const mobileJpg = await generateJpegFixture(browser, 'test-mobile-750x800.jpg', 750, 800, '#1D3B2C');
  let createdBannerId = null;
  let uploadedDesktopUrl = '';
  let uploadedMobileUrl = '';

  try {
    console.log('--- 1. Admin Login & Upload Real Desktop + Mobile JPEGs to Laravel Storage ---');
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();

    await adminPage.goto(`${APP_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.fill('input[name="identifier"]', 'admin@yogineehealthcare.com');
    await adminPage.fill('input[name="password"]', 'Admin@123456');
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.includes('login'), { timeout: 10000 });

    await adminPage.goto(`${APP_URL}/admin/banners`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('text=Active Slides:', { timeout: 8000 });

    // Confirm IndexedDB demo notice is completely gone
    await adminPage.getByRole('button', { name: 'Add Slide' }).click();
    const modalText = await adminPage.locator('form').innerText();
    assert.ok(!modalText.includes('IndexedDB'), 'Misleading IndexedDB notice must not appear');
    assert.ok(modalText.includes('Laravel'), 'Uploader helper should reference Laravel server storage');

    await adminPage.fill('input[placeholder*="Festive Offer Banner"]', 'Uploaded Real Storage Test Slide');
    await adminPage.fill('input[placeholder*="/product/yoginee-bhringa-hair-oil-100ml"]', '/product/yoginee-bhringa-hair-oil-100ml');

    const fileInputs = adminPage.locator('input[type="file"]');
    // Desktop JPEG upload
    const [desktopUploadRes] = await Promise.all([
      adminPage.waitForResponse((r) => r.url().includes('/api/v1/admin/media') && r.request().method() === 'POST'),
      fileInputs.nth(0).setInputFiles(desktopJpg),
    ]);
    assert.strictEqual(desktopUploadRes.status(), 201, 'Desktop /admin/media upload must return 201');
    const desktopJson = await desktopUploadRes.json();
    uploadedDesktopUrl = desktopJson.data.url;
    assert.ok(uploadedDesktopUrl.startsWith('/storage/banners/'), `Unexpected desktop URL: ${uploadedDesktopUrl}`);
    assert.ok(!uploadedDesktopUrl.includes('blob:') && !uploadedDesktopUrl.includes('data:'), 'Must not be blob/data URL');
    console.log('  ✓ Desktop upload returned:', uploadedDesktopUrl, 'path:', desktopJson.data.path);

    // Mobile JPEG upload
    const [mobileUploadRes] = await Promise.all([
      adminPage.waitForResponse((r) => r.url().includes('/api/v1/admin/media') && r.request().method() === 'POST'),
      fileInputs.nth(1).setInputFiles(mobileJpg),
    ]);
    assert.strictEqual(mobileUploadRes.status(), 201, 'Mobile /admin/media upload must return 201');
    const mobileJson = await mobileUploadRes.json();
    uploadedMobileUrl = mobileJson.data.url;
    assert.ok(uploadedMobileUrl.startsWith('/storage/banners/'), `Unexpected mobile URL: ${uploadedMobileUrl}`);
    console.log('  ✓ Mobile upload returned:', uploadedMobileUrl, 'path:', mobileJson.data.path);

    // Verify files physically exist in backend/storage/app/public/banners/
    const desktopDiskFile = path.join(BANNERS_STORAGE_DIR, path.basename(desktopJson.data.path));
    const mobileDiskFile = path.join(BANNERS_STORAGE_DIR, path.basename(mobileJson.data.path));
    assert.ok(fs.existsSync(desktopDiskFile), `Desktop file missing on disk: ${desktopDiskFile}`);
    assert.ok(fs.existsSync(mobileDiskFile), `Mobile file missing on disk: ${mobileDiskFile}`);

    // Save banner
    const [saveRes] = await Promise.all([
      adminPage.waitForResponse((r) => r.url().endsWith('/api/v1/admin/banners') && r.request().method() === 'POST'),
      adminPage.getByRole('button', { name: 'Save Slide' }).click(),
    ]);
    assert.strictEqual(saveRes.status(), 201);
    const savedData = (await saveRes.json()).data;
    createdBannerId = savedData.id;
    assert.strictEqual(savedData.desktopImagePath, desktopJson.data.path, 'DB desktop path must store relative disk path');
    assert.strictEqual(savedData.mobileImagePath, mobileJson.data.path, 'DB mobile path must store relative disk path');
    console.log(`  ✓ Banner saved (id=${createdBannerId}) with relative paths in MySQL.`);

    // Reload Admin page & confirm both thumbnails still load with HTTP 200
    await adminPage.reload({ waitUntil: 'networkidle' });
    await adminPage.waitForSelector('text=Uploaded Real Storage Test Slide', { timeout: 8000 });
    const thumbCheck = await adminPage.evaluate((url) => {
      const imgs = Array.from(document.querySelectorAll('img'));
      const match = imgs.find((i) => i.getAttribute('src') === url);
      return match ? { complete: match.complete, naturalWidth: match.naturalWidth } : null;
    }, uploadedDesktopUrl);
    assert.ok(thumbCheck && thumbCheck.complete && thumbCheck.naturalWidth === 1472, `Admin thumbnail failed after reload: ${JSON.stringify(thumbCheck)}`);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'admin-uploaded-banner.png') });
    console.log('  ✓ Admin reload confirmed persistent desktop image:', thumbCheck);

    // Verify both desktop & mobile /storage/banners/* URLs return HTTP 200 + image/jpeg from Vite (proxied to Laravel)
    const dFetch = await adminPage.evaluate(async (u) => {
      const r = await fetch(u);
      return { status: r.status, type: r.headers.get('content-type') };
    }, uploadedDesktopUrl);
    const mFetch = await adminPage.evaluate(async (u) => {
      const r = await fetch(u);
      return { status: r.status, type: r.headers.get('content-type') };
    }, uploadedMobileUrl);
    assert.strictEqual(dFetch.status, 200);
    assert.ok(dFetch.type?.includes('image/jpeg'));
    assert.strictEqual(mFetch.status, 200);
    assert.ok(mFetch.type?.includes('image/jpeg'));
    console.log('  ✓ /storage/ proxy verified HTTP 200 image/jpeg for desktop & mobile.');
    await adminCtx.close();

    console.log('\n--- 2. Opening Separate Incognito Customer Storefront (Desktop & Mobile) ---');
    const guestDesktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const guestDesktopPage = await guestDesktopCtx.newPage();
    await guestDesktopPage.goto(APP_URL, { waitUntil: 'networkidle' });
    const desktopDots = guestDesktopPage.locator('.hero-controls-bar .slider-dot');
    const dotCount = await desktopDots.count();
    await desktopDots.nth(dotCount - 1).click();
    await guestDesktopPage.evaluate(() => window.scrollTo(0, 0));
    await guestDesktopPage.waitForTimeout(950);

    const storefrontDesktopCheck = await guestDesktopPage.evaluate((expectedUrl) => {
      const imgs = Array.from(document.querySelectorAll('.hero-slide img'));
      const target = imgs.find((i) => i.getAttribute('src') === expectedUrl);
      return target ? { src: target.getAttribute('src'), complete: target.complete, naturalWidth: target.naturalWidth, currentSrc: target.currentSrc } : null;
    }, uploadedDesktopUrl);
    assert.ok(storefrontDesktopCheck && storefrontDesktopCheck.complete && storefrontDesktopCheck.naturalWidth === 1472, `Guest desktop storefront check failed: ${JSON.stringify(storefrontDesktopCheck)}`);
    await guestDesktopPage.screenshot({ path: path.join(SHOT_DIR, 'storefront-uploaded-desktop.png') });
    console.log('  ✓ Guest incognito desktop storefront loaded uploaded JPEG:', storefrontDesktopCheck);
    await guestDesktopCtx.close();

    const guestMobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const guestMobilePage = await guestMobileCtx.newPage();
    await guestMobilePage.goto(APP_URL, { waitUntil: 'networkidle' });
    const mobileDots = guestMobilePage.locator('.hero-controls-bar .slider-dot');
    await mobileDots.nth((await mobileDots.count()) - 1).click();
    await guestMobilePage.evaluate(() => window.scrollTo(0, 0));
    await guestMobilePage.waitForTimeout(950);

    const storefrontMobileCheck = await guestMobilePage.evaluate((expectedMobileUrl) => {
      const sources = Array.from(document.querySelectorAll('.hero-slide picture source'));
      const matchedSource = sources.find((s) => s.getAttribute('srcset') === expectedMobileUrl);
      const img = matchedSource?.parentElement?.querySelector('img');
      return img ? { srcset: matchedSource.getAttribute('srcset'), currentSrc: img.currentSrc, complete: img.complete, naturalWidth: img.naturalWidth } : null;
    }, uploadedMobileUrl);
    assert.ok(storefrontMobileCheck && storefrontMobileCheck.complete && storefrontMobileCheck.naturalWidth === 750, `Guest mobile storefront check failed: ${JSON.stringify(storefrontMobileCheck)}`);
    await guestMobilePage.screenshot({ path: path.join(SHOT_DIR, 'storefront-uploaded-mobile.png') });
    console.log('  ✓ Guest incognito mobile storefront loaded uploaded mobile JPEG:', storefrontMobileCheck);
    await guestMobileCtx.close();

    console.log('\n--- 3. Verifying Deactivation Removes Banner from Homepage & Cleanup Deletes Files ---');
    const cleanupCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const cleanupPage = await cleanupCtx.newPage();
    await cleanupPage.goto(`${APP_URL}/admin/login`, { waitUntil: 'networkidle' });
    await cleanupPage.fill('input[name="identifier"]', 'admin@yogineehealthcare.com');
    await cleanupPage.fill('input[name="password"]', 'Admin@123456');
    await cleanupPage.click('button[type="submit"]');
    await cleanupPage.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.includes('login'));
    await cleanupPage.goto(`${APP_URL}/admin/banners`, { waitUntil: 'networkidle' });
    await cleanupPage.waitForSelector('text=Uploaded Real Storage Test Slide');

    // Deactivate last slide
    await Promise.all([
      cleanupPage.waitForResponse((r) => r.url().includes('/api/v1/admin/banners/') && r.request().method() === 'PATCH'),
      cleanupPage.getByRole('button', { name: 'Deactivate', exact: true }).last().click(),
    ]);

    const checkHidden = await cleanupPage.evaluate(async () => {
      const r = await fetch('/api/v1/banners?placement=banner_1');
      return (await r.json()).data.length;
    });
    assert.strictEqual(checkHidden, 4, 'Deactivating test banner must hide it from public storefront (4 remaining)');
    console.log('  ✓ Deactivation immediately removed uploaded banner from public storefront.');

    // Delete test banner & verify files cleaned up
    await Promise.all([
      cleanupPage.waitForResponse((r) => r.url().includes(`/api/v1/admin/banners/${createdBannerId}`) && r.request().method() === 'DELETE'),
      (async () => {
        await cleanupPage.locator('button[title="Delete slide"]').last().click();
        await cleanupPage.getByRole('button', { name: 'Delete', exact: true }).click();
      })(),
    ]);
    await cleanupPage.waitForTimeout(400);
    assert.ok(!fs.existsSync(desktopDiskFile), 'Desktop file should be removed cleanly on banner delete');
    assert.ok(!fs.existsSync(mobileDiskFile), 'Mobile file should be removed cleanly on banner delete');
    console.log('  ✓ Deleted test banner & verified unused storage/app/public/banners/* files removed cleanly.');

    await cleanupCtx.close();
    console.log('\n✓ ALL BANNER UPLOAD-TO-LARAVEL-TO-STOREFRONT PERSISTENCE CHECKS PASSED!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Upload persistence verification failed:', err);
  process.exit(1);
});
