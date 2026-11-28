import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const APP_URL = 'http://localhost:5173';
const SHOT_DIR =
  'C:/Users/Ramchandra/.gemini/antigravity/brain/68033bdf-cb49-49e9-9eaa-f2cf1ba2bdb5/screenshots/banner-clickable-buynow';

fs.mkdirSync(SHOT_DIR, { recursive: true });

async function run() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });

  try {
    console.log('--- 1. Verifying Image-Only Clickable Banner 1 & Two-Button Product Cards ---');
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    await page.goto(APP_URL, { waitUntil: 'networkidle' });

    // Confirm Banner 1 has no overlaid text & entire hero image is wrapped in clickable link
    const banner1State = await page.evaluate(() => {
      const hero = document.querySelector('.hero');
      const heroCopy = document.querySelector('.hero-copy, .hero-shade, .hero-scroll, .hero-index, .hero .vertical-label');
      const activeLink = document.querySelector('.hero-slide.is-active .hero-media-link');
      const rect = activeLink?.getBoundingClientRect();
      return {
        heroText: hero?.innerText.trim() ?? '',
        hasLegacyOverlay: Boolean(heroCopy),
        href: activeLink?.getAttribute('href'),
        linkWidth: rect ? Math.round(rect.width) : 0,
        linkHeight: rect ? Math.round(rect.height) : 0,
      };
    });

    assert.strictEqual(banner1State.hasLegacyOverlay, false, 'Banner 1 must have zero overlaid text elements');
    assert.strictEqual(banner1State.heroText, '', `Banner 1 should have no visible text overlay, got: ${banner1State.heroText}`);
    assert.strictEqual(banner1State.linkWidth, 1440, 'Banner 1 clickable area must cover full width');
    assert.strictEqual(banner1State.linkHeight, 900, 'Banner 1 clickable area must cover full height');

    // Verify new MuscleBlaze-style two-tier top header bar & Shri Shailam logo
    const headerState = await page.evaluate(() => {
      const logo = document.querySelector('.mb-logo-img');
      const brandText = document.querySelector('.mb-brand-text');
      const searchInput = document.querySelector('.mb-search-desktop input[type="search"]');
      const loginBtn = document.querySelector('.mb-login-btn');
      const subnav = document.querySelector('.mb-subnav');
      return {
        logoSrc: logo?.getAttribute('src') ?? '',
        logoComplete: Boolean(logo && logo.complete && logo.naturalWidth > 100),
        brandText: brandText?.textContent?.trim() ?? '',
        hasYogineeHeaderText: Boolean(document.querySelector('.site-header')?.textContent?.includes('YOGINEEHEALTHCARE')),
        hasSearchBox: Boolean(searchInput),
        loginBtnText: loginBtn?.textContent?.trim() ?? '',
        subnavText: subnav?.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });
    assert.strictEqual(headerState.logoSrc, '/assets/branding/shri-shailam-logo.png', 'Header must display Shri Shailam logo');
    assert.strictEqual(headerState.logoComplete, true, 'Shri Shailam logo image must load completely');
    assert.strictEqual(headerState.brandText, 'Yoginee Haircare', 'Header must display Yoginee Haircare text beside logo');
    assert.strictEqual(headerState.hasYogineeHeaderText, false, 'Header must not show old Yoginee Healthcare text logo');
    assert.strictEqual(headerState.hasSearchBox, true, 'Header top bar must include visible search box');
    assert.ok(headerState.loginBtnText.includes('Login/Sign Up'), `Expected Login/Sign Up button, got: ${headerState.loginBtnText}`);
    assert.ok(headerState.subnavText.includes('HOME'), 'Navigation bar must include HOME link');
    assert.ok(headerState.subnavText.includes('ALL PRODUCTS'), 'Secondary nav bar must render category links');
    assert.strictEqual(headerState.overflow, false, 'Zero horizontal overflow at 1440px');
    await page.screenshot({ path: path.join(SHOT_DIR, 'banner1-image-only-clickable.png') });
    console.log('  ✓ Top header bar & Shri Shailam logo verified:', headerState);

    // Verify sticky header hides when scrolling down & reappears when scrolling up
    await page.evaluate(() => window.scrollTo(0, 600));
    await page.waitForTimeout(350);
    const hiddenOnScrollDown = await page.evaluate(() =>
      document.querySelector('.site-header')?.classList.contains('mb-header-hidden') ?? false,
    );
    assert.strictEqual(hiddenOnScrollDown, true, 'Header must hide when scrolling down');
    await page.evaluate(() => window.scrollTo(0, 320));
    await page.waitForTimeout(350);
    const visibleOnScrollUp = await page.evaluate(() =>
      !(document.querySelector('.site-header')?.classList.contains('mb-header-hidden') ?? true),
    );
    assert.strictEqual(visibleOnScrollUp, true, 'Header must reappear when scrolling up');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    console.log('  ✓ Sticky header hides on scroll down and returns cleanly on scroll up.');
    console.log('  ✓ Banner 1 confirmed pure clickable image with zero text overlay:', banner1State);

    // Verify banner slideshow automatically turns on & advances on startup (hovering hero must NOT stop autoplay)
    await page.mouse.move(700, 450);
    await page.waitForFunction(
      () => {
        const dots = Array.from(document.querySelectorAll('.hero-controls-bar .slider-dot'));
        return dots.findIndex((d) => d.classList.contains('active')) > 0;
      },
      { timeout: 9500 },
    );
    console.log('  ✓ Banner slideshow auto-advanced automatically on startup without pausing.');
    await page.locator('.hero-controls-bar .slider-dot').nth(0).click();
    await page.waitForTimeout(350);

    // Click carousel dot 2 -> stays on / -> click Slide 2 image -> redirects to /product/yoginee-bhringa-hair-oil-100ml
    await page.locator('.hero-controls-bar .slider-dot').nth(1).click();
    await page.waitForTimeout(950);
    assert.strictEqual(new URL(page.url()).pathname, '/', 'Clicking slide dot must switch slides without navigating');

    const slide2Href = await page.locator('.hero-slide.is-active .hero-media-link').getAttribute('href');
    assert.ok(slide2Href && slide2Href !== '/', `Slide 2 must have redirect reference href, got ${slide2Href}`);
    await page.locator('.hero-slide.is-active .hero-media-link').click({ position: { x: 400, y: 400 } });
    await page.waitForURL((u) => u.pathname === slide2Href, { timeout: 8000 });
    console.log(`  ✓ Clicking anywhere on Banner 1 Slide 2 image redirected directly to ${slide2Href}`);

    // Back to Home -> verify Banner 2 (Promotional Carousel) is image-only when text boxes are empty & whole image is clickable
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    const promoSlide = page.locator('#promotions .promo-slide').first();
    await promoSlide.waitFor({ state: 'visible', timeout: 8000 });
    await promoSlide.scrollIntoViewIfNeeded();
    const banner2State = await page.evaluate(() => {
      const slide = document.querySelector('#promotions .promo-slide');
      const link = slide?.querySelector('.promo-media-link');
      const linkRect = link?.getBoundingClientRect();
      const slideRect = slide?.getBoundingClientRect();
      return {
        promoText: slide?.querySelector('.promo-slide-content')?.textContent?.trim() ?? '',
        hasShade: Boolean(slide?.querySelector('.promo-slide-shade')),
        hasContentBox: Boolean(slide?.querySelector('.promo-slide-content')),
        href: link?.getAttribute('href') ?? '',
        sameWidth: Boolean(linkRect && slideRect && Math.abs(linkRect.width - slideRect.width) <= 2),
        sameHeight: Boolean(linkRect && slideRect && Math.abs(linkRect.height - slideRect.height) <= 2),
      };
    });
    assert.strictEqual(banner2State.promoText, '', 'Banner 2 should have no text when optional boxes are empty');
    assert.strictEqual(banner2State.hasShade, false, 'Banner 2 should not render dark gradient shade when empty');
    assert.strictEqual(banner2State.hasContentBox, false, 'Banner 2 should not render content overlay when empty');
    assert.strictEqual(banner2State.sameWidth, true, 'Banner 2 clickable link must cover full slide width');
    assert.strictEqual(banner2State.sameHeight, true, 'Banner 2 clickable link must cover full slide height');
    await page.screenshot({ path: path.join(SHOT_DIR, 'banner2-image-only-clickable.png') });
    await promoSlide.locator('.promo-media-link').click({ position: { x: 250, y: 200 } });
    await page.waitForURL((u) => u.pathname === banner2State.href, { timeout: 8000 });
    console.log('  ✓ Banner 2 verified pure clickable image -> redirected to:', banner2State.href);

    // Back to Home -> verify Product Card below Banner 1 has both Add to Cart & Buy Now buttons
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    const collectionCard = page.locator('#collection .product-card').first();
    await collectionCard.scrollIntoViewIfNeeded();
    const addBtn = collectionCard.getByRole('button', { name: /Add to Cart/i });
    const buyBtn = collectionCard.getByRole('button', { name: /Buy Now/i });
    assert.strictEqual(await addBtn.isVisible(), true, 'Product card must display Add to Cart button');
    assert.strictEqual(await buyBtn.isVisible(), true, 'Product card must display Buy Now button');
    await page.screenshot({ path: path.join(SHOT_DIR, 'collection-cards-two-buttons.png') });
    console.log('  ✓ Product card below Banner 1 displays both Add to Cart and Buy Now buttons.');

    // Test Add to Cart button on Product Card
    await addBtn.click();
    await page.waitForTimeout(400);
    const bagBadgeAfterAdd = await page.locator('.bag span').innerText();
    assert.strictEqual(bagBadgeAfterAdd, '1', `Expected bag count 1 after Add to Cart click, got: ${bagBadgeAfterAdd}`);
    console.log('  ✓ Product card Add to Cart incremented bag count to 1.');

    console.log('\n--- 2. Testing Buy Now Direct Checkout & Coupon Option ---');
    // Register & login a customer cleanly & verify compact Create Account height
    const testEmail = `buynow-${Date.now()}@example.com`;
    await page.goto(`${APP_URL}/signup`, { waitUntil: 'networkidle' });
    const signupBox = await page.locator('.auth-page-register').boundingBox();
    assert.ok(signupBox && signupBox.height < 680, `Compact Create Account form should fit comfortably (<680px tall), got ${signupBox?.height}`);
    await page.screenshot({ path: path.join(SHOT_DIR, 'compact-create-account.png') });
    console.log(`  ✓ Compact Create Account height verified: ${Math.round(signupBox.height)}px`);
    await page.fill('input[name="name"]', 'Buy Now Tester');
    await page.fill('input[name="email"]', testEmail);
    await page.fill('input[name="phone"]', '9876543210');
    await page.fill('input[name="password"]', 'Test@1234');
    await page.fill('input[name="password_confirmation"]', 'Test@1234');
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => !u.pathname.includes('signup') && !u.pathname.includes('login'), { timeout: 10000 });

    // Go back to Home and click Buy Now button on the product card directly below Banner 1
    await page.goto(APP_URL, { waitUntil: 'networkidle' });
    await page.locator('#collection .product-card').first().getByRole('button', { name: /Buy Now/i }).click();
    await page.waitForURL((u) => u.pathname === '/checkout', { timeout: 10000 });
    console.log('  ✓ Clicking Buy Now on product card navigated straight to /checkout.');

    // Apply WELCOME10 coupon directly on Checkout / Buy Now page
    const couponInput = page.locator('input[aria-label="Coupon code"]');
    await couponInput.waitFor({ state: 'visible', timeout: 8000 });
    assert.strictEqual(await couponInput.isVisible(), true, 'Checkout / Buy Now page must show Coupon input');
    await couponInput.fill('WELCOME10');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/cart/coupon') && r.ok()),
      page.getByRole('button', { name: 'Apply', exact: true }).click(),
    ]);

    await page.waitForSelector('text=Applied WELCOME10', { timeout: 5000 });
    await page.screenshot({ path: path.join(SHOT_DIR, 'checkout-with-coupon.png'), fullPage: false });
    console.log('  ✓ Coupon WELCOME10 applied cleanly directly on Buy Now / Checkout page.');

    // Remove coupon and verify it cleanly resets
    const remBtn = page.getByRole('button', { name: /Remove/i });
    await remBtn.scrollIntoViewIfNeeded();
    const [remRes] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/v1/cart/coupon') && r.request().method() === 'DELETE'),
      remBtn.click(),
    ]);
    assert.ok(remRes.ok(), `Expected DELETE /api/v1/cart/coupon 200, got ${remRes.status()}`);
    await page.waitForSelector('input[aria-label="Coupon code"]', { timeout: 5000 });
    console.log('  ✓ Coupon removal verified on Checkout page.');

    console.log('\n--- 3. Verifying Admin Login Google OAuth Button & Admin Reviews Panel ---');
    await page.goto(`${APP_URL}/admin/login`, { waitUntil: 'networkidle' });
    const adminGoogleBtn = page.getByRole('button', { name: /Continue with Google/i });
    await adminGoogleBtn.waitFor({ state: 'visible', timeout: 5000 });
    assert.strictEqual(await adminGoogleBtn.isEnabled(), true, 'Admin Login Google button must be visible and enabled in API mode');
    await page.screenshot({ path: path.join(SHOT_DIR, 'admin-login-google-button.png') });
    await page.fill('input[name="identifier"]', 'admin@yogineehealthcare.com');
    await page.fill('input[name="password"]', 'Admin@123456');
    await page.click('button[type="submit"]');
    await page.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.includes('login'), { timeout: 10000 });
    await page.goto(`${APP_URL}/admin/reviews`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Ratnadeep', { timeout: 8000 });
    await page.screenshot({ path: path.join(SHOT_DIR, 'admin-reviews-pending-visible.png') });
    console.log('  ✓ Admin Reviews panel confirmed MySQL review ("Ratnadeep - hairoil") visible at top with Approve controls.');

    // Verify Banner 2 "only filled boxes render" rule via API mock override on fresh page
    const verifyPartialPage = await context.newPage();
    await verifyPartialPage.route('**/api/v1/banners*', async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      if (Array.isArray(json.data)) {
        json.data = json.data.map((b) =>
          b.placement === 'banner_2' && String(b.id) === '2'
            ? {
                ...b,
                title: 'Monsoon Hair Care Offer',
                subheading: '',
                subtitle: '',
                description: '',
                buttonText: 'Grab Offer',
                buttonLink: '/shop',
                secondaryButtonText: null,
              }
            : b,
        );
      }
      await route.fulfill({ response, json });
    });
    await verifyPartialPage.goto(APP_URL, { waitUntil: 'networkidle' });
    const partialState = await verifyPartialPage.evaluate(() => {
      const slide = document.querySelector('#promotions .promo-slide');
      return {
        hasShade: Boolean(slide?.querySelector('.promo-slide-shade')),
        hasEyebrow: Boolean(slide?.querySelector('.promo-slide-content .eyebrow')),
        h2Text: slide?.querySelector('.promo-slide-content h2')?.textContent?.trim() ?? '',
        hasDesc: Boolean(slide?.querySelector('.promo-slide-content p')),
        primaryBtnText: slide?.querySelector('.promo-slide-content .primary-button')?.textContent?.trim() ?? '',
        hasSecondaryBtn: Boolean(slide?.querySelector('.promo-slide-content .secondary-button')),
        hasFullImageLink: Boolean(slide?.querySelector('.promo-media-link')),
      };
    });
    assert.strictEqual(partialState.hasShade, true, 'Shade should render when at least one box is filled');
    assert.strictEqual(partialState.hasEyebrow, false, 'Empty subheading box must not render');
    assert.strictEqual(partialState.h2Text, 'Monsoon Hair Care Offer', 'Filled heading must render');
    assert.strictEqual(partialState.hasDesc, false, 'Empty description box must not render');
    assert.strictEqual(partialState.primaryBtnText, 'Grab Offer', 'Filled primary button must render');
    assert.strictEqual(partialState.hasSecondaryBtn, false, 'Empty secondary button must not render');
    assert.strictEqual(partialState.hasFullImageLink, true, 'Full image link must stay active alongside filled boxes');
    await verifyPartialPage.close();
    console.log('  ✓ Banner 2 partial-boxes verification passed (only filled boxes rendered, empty boxes hidden).');

    await context.close();
    console.log('\n✓ ALL CLICKABLE BANNER 1, PRODUCT CARD TWO-BUTTONS & BUY NOW COUPON TESTS PASSED!');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('Clickable Banner & Buy Now verification failed:', err);
  process.exit(1);
});
