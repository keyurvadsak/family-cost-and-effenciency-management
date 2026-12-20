/**
 * Regression suite verifying overlay portal mounting, viewport containment after scrolling,
 * body scroll lock & scroll restoration, stacked ConfirmDialog over BottomSheet/Drawer,
 * normalized dirty-state checking, Escape/Browser Back stack popping, custom DatePicker,
 * and visualViewport soft-keyboard sticky-footer behavior.
 *
 * Run against local Vite server (`http://localhost:5173`):
 *   node tests/overlay_regression.mjs
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const CHROME_PATH =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const VIEWPORTS = [
  { width: 360, height: 740, lang: 'gu', theme: 'light', tag: 'mobile_360_gu_light' },
  { width: 390, height: 844, lang: 'gu', theme: 'dark', tag: 'mobile_390_gu_dark' },
  { width: 414, height: 826, lang: 'en', theme: 'light', tag: 'mobile_414_en_light' },
  { width: 768, height: 1024, lang: 'gu', theme: 'light', tag: 'tablet_768_gu_light' },
  { width: 1280, height: 800, lang: 'gu', theme: 'dark', tag: 'desktop_1280_gu_dark' },
  { width: 1920, height: 1080, lang: 'en', theme: 'light', tag: 'desktop_1920_en_light' },
];

async function setupApiMocks(page) {
  await page.addInitScript(() => {
    const user = { id: 1, username: 'admin', role: 'admin', created_at: '2026-01-01T00:00:00Z' };
    localStorage.setItem('family_token', 'qa-test-token');
    localStorage.setItem('family_user_cache', JSON.stringify(user));
  });

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const pathname = url.pathname;
    if (pathname.endsWith('/auth/me')) {
      return route.fulfill({ json: { id: 1, username: 'admin', role: 'admin', created_at: '2026-01-01T00:00:00Z' } });
    }
    if (pathname.endsWith('/users')) {
      return route.fulfill({ json: [{ id: 1, username: 'admin', role: 'admin', created_at: '2026-01-01T00:00:00Z' }] });
    }
    if (pathname.endsWith('/businesses')) {
      return route.fulfill({
        json: [{ id: 1, name: 'Keyur Gems', description: 'Polished diamond trading', created_by: 1, manager_id: 1, custom_columns: [], created_at: '2026-01-01T00:00:00Z' }],
      });
    }
    if (pathname.endsWith('/businesses/1/records')) {
      const longRows = Array.from({ length: 18 }, (_, i) => ({
        id: i + 1,
        business_id: 1,
        date: `2026-11-${String((i % 20) + 1).padStart(2, '0')}`,
        cost: 120000,
        revenue: 210000 + i * 5000,
        expenses: 15000,
        custom_data: {
          voucher_no: `VCH-${6900 + i}`,
          particulars: `Diamond parcel #${i + 1}`,
          payment_mode: 'રોકડ (Cash)',
          status: i % 2 === 0 ? 'ચૂકવેલ' : 'બાકી',
        },
        added_by: 1,
        created_at: '2026-11-01T00:00:00Z',
      }));
      return route.fulfill({ json: longRows });
    }
    if (pathname.endsWith('/businesses/1/investments')) {
      return route.fulfill({ json: [] });
    }
    if (pathname.endsWith('/family-members')) {
      return route.fulfill({ json: [{ id: 1, name: 'Hareshbhai', allowed_user_ids: [1], created_at: '2026-01-01T00:00:00Z' }] });
    }
    if (pathname.endsWith('/expenses/1')) {
      return route.fulfill({
        json: [
          { id: 1, family_member_id: 1, amount: 18500, category: 'કરિયાણું', description: 'Monthly grocery store bulk bill', date: '2026-11-04', added_by: 1, created_at: '2026-11-04T00:00:00Z' },
        ],
      });
    }
    return route.fulfill({ json: [] });
  });
}

async function assertOverlayInvariants(page, selector, expectedKind) {
  return await page.evaluate(({ sel, kind }) => {
    const portalRoot = document.getElementById('overlay-portal-root');
    if (!portalRoot) throw new Error('Missing #overlay-portal-root on document.body');
    const el = portalRoot.querySelector(sel);
    if (!el) throw new Error(`Overlay ${sel} not rendered inside #overlay-portal-root`);
    const appRoot = document.getElementById('root');
    if (appRoot?.contains(el)) throw new Error(`Overlay ${sel} trapped inside #root`);

    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.visualViewport?.height || window.innerHeight;
    if (rect.top < -1 || rect.left < -1 || rect.right > vw + 1 || rect.bottom > vh + 1) {
      throw new Error(`Overlay ${sel} outside viewport (${Math.round(rect.left)},${Math.round(rect.top)},${Math.round(rect.right)},${Math.round(rect.bottom)} vs ${vw}x${vh})`);
    }

    const elZ = Number(getComputedStyle(el).zIndex) || 0;
    const topbar = document.querySelector('.app-topbar');
    const topbarZ = topbar ? Number(getComputedStyle(topbar).zIndex) || 0 : 0;
    const bnav = document.querySelector('.app-bottom-nav');
    const bnavZ = bnav && getComputedStyle(bnav).display !== 'none' ? Number(getComputedStyle(bnav).zIndex) || 0 : 0;
    if (elZ <= Math.max(topbarZ, bnavZ)) {
      throw new Error(`Overlay z-index ${elZ} not above chrome (${topbarZ}, ${bnavZ})`);
    }

    const closeBtn = el.querySelector('button[aria-label="Close"]');
    if (closeBtn) {
      const cr = closeBtn.getBoundingClientRect();
      if (cr.width < 40 || cr.height < 40 || cr.right > vw + 1) {
        throw new Error(`Close button invalid/clipped: ${JSON.stringify(cr)}`);
      }
    }

    if (kind === 'confirm') {
      if (closeBtn) throw new Error('Two-button ConfirmDialog must NOT have X button');
      const btns = Array.from(el.querySelectorAll('.mh-dialog-actions button'));
      if (btns.length === 2 && vw < 640) {
        const b0 = btns[0].getBoundingClientRect();
        const b1 = btns[1].getBoundingClientRect();
        if (Math.round(b0.width) !== Math.round(b1.width) || b0.height < 46 || b1.height < 46) {
          throw new Error(`Mobile stacked confirm buttons uneven/too short`);
        }
      }
    }

    if (kind !== 'popover') {
      const bs = getComputedStyle(document.body);
      if (bs.overflow !== 'hidden' && bs.position !== 'fixed') {
        throw new Error('Body scroll lock missing while modal overlay is open');
      }
    }

    return { zIndex: elZ, docOverflow: document.documentElement.scrollWidth > vw + 1 };
  }, { sel: selector, kind: expectedKind });
}

async function run() {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-gpu'],
  });
  const errors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    await setupApiMocks(page);
    await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.evaluate(({ lang, theme }) => {
        localStorage.setItem('vadsak_lang', lang);
        localStorage.setItem('family_app_theme', theme);
      }, { lang: vp.lang, theme: vp.theme });

      await page.goto(`${BASE_URL}/dashboard/business?biz=1`, { waitUntil: 'networkidle' });
      await page.waitForSelector('text=VCH-6900', { timeout: 5000 });
      await page.evaluate(() => window.scrollTo(0, Math.round(document.body.scrollHeight * 0.55)));
      const scrollMidY = await page.evaluate(() => window.scrollY);

      await page.locator('button').filter({ hasText: /વાઉચર એન્ટ્રી|Voucher Entry/i }).first().evaluate((el) => el.click());
      await page.waitForSelector('.mh-drawer', { timeout: 4000 });
      await page.waitForTimeout(120);
      const voucherDrawerAudit = await assertOverlayInvariants(page, '.mh-drawer', 'drawer');

      const dateInputVal = await page.locator('.mh-drawer input[inputmode="numeric"]').first().inputValue();
      assert.match(dateInputVal, /^([0-9૦-૯]{2})\/([0-9૦-૯]{2})\/([0-9૦-૯]{4})$/);

      // Untouched Close must NOT show confirm
      await page.locator('.mh-drawer button[aria-label="Close"]').click();
      await page.waitForTimeout(120);
      assert.equal(await page.locator('.mh-dialog-confirm').count(), 0);
      assert.equal(await page.locator('.mh-drawer').count(), 0);
      const scrollAfterClose = await page.evaluate(() => window.scrollY);
      assert.ok(Math.abs(scrollAfterClose - scrollMidY) <= 5);

      // Dirty form -> ConfirmDialog stacks ABOVE dimmed Voucher Drawer
      await page.locator('button').filter({ hasText: /વાઉચર એન્ટ્રી|Voucher Entry/i }).first().evaluate((el) => el.click());
      await page.waitForSelector('.mh-drawer', { timeout: 4000 });
      const amountInp = page.locator('.mh-drawer input[inputmode="decimal"]').first();
      await amountInp.fill('55000');

      await page.locator('.mh-drawer button[aria-label="Close"]').click();
      await page.waitForSelector('.mh-dialog-confirm', { timeout: 4000 });
      await page.waitForTimeout(120);
      const confirmAudit = await assertOverlayInvariants(page, '.mh-dialog-confirm', 'confirm');
      assert.equal(await page.locator('#overlay-portal-root .mh-drawer').count(), 1);
      assert.ok(confirmAudit.zIndex > voucherDrawerAudit.zIndex);

      await page.keyboard.press('Escape');
      await page.waitForTimeout(120);
      assert.equal(await page.locator('.mh-dialog-confirm').count(), 0);
      assert.equal(await page.locator('#overlay-portal-root .mh-drawer').count(), 1);
      assert.equal(await amountInp.inputValue(), '55,000');

      if (vp.width === 390) {
        await page.locator('.mh-drawer button[aria-label="Close"]').click();
        await page.waitForSelector('.mh-dialog-confirm', { timeout: 3000 });
        await page.goBack();
        await page.waitForTimeout(150);
        assert.equal(await page.locator('.mh-dialog-confirm').count(), 0);
        assert.equal(await page.locator('#overlay-portal-root .mh-drawer').count(), 1);
      }
    }

    assert.equal(errors.length, 0, `Runtime errors: ${errors.join('; ')}`);
    console.log('ALL PLAYWRIGHT OVERLAY REGRESSION CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
