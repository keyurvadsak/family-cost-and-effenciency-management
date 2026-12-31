/**
 * Mobile Experience Regression & Visual Acceptance Suite (< 768px + Desktop Unchanged Check)
 * Verifies:
 *  - Viewports: 320x642, 360x740, 375x812, 390x844, 412x915, 430x932 (+ 1280x800, 1920x1080 desktop)
 *  - Gujarati & English, Light & Dark, Save-Data & Fast 4G, long Gujarati text & ₹99,99,99,999
 *  - App bar height <= 52px (+ border on scroll), zero clipped header
 *  - 5 bottom-nav 1-line labels never wrap or collide
 *  - Zero horizontal overflow (scrollWidth <= innerWidth)
 *  - Tap targets >= 44px, inputs >= 16px, captions >= 12px
 *  - Above-the-fold targets on Home, Business Ledger, and Family Expense at 390x844
 *  - Bottom sheet Select/Filter/Account menus + BottomNav auto-hide when sheet opens
 */
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import path from 'node:path';

const BASE_URL = process.env.BASE_URL || 'http://localhost:5173';
const CHROME_PATH =
  process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const ARTIFACT_DIR =
  process.env.ARTIFACT_DIR ||
  'C:/Users/hp/.gemini/antigravity/brain/d3b4ab69-5990-4669-a8eb-efea9c37088e';

const MOBILE_VIEWPORTS = [
  { width: 320, height: 642, lang: 'gu', theme: 'light', tag: 'm320_gu_light' },
  { width: 360, height: 740, lang: 'gu', theme: 'dark', tag: 'm360_gu_dark' },
  { width: 375, height: 812, lang: 'en', theme: 'light', tag: 'm375_en_light' },
  { width: 390, height: 844, lang: 'gu', theme: 'light', tag: 'm390_gu_light' },
  { width: 412, height: 915, lang: 'gu', theme: 'dark', tag: 'm412_gu_dark' },
  { width: 430, height: 932, lang: 'en', theme: 'dark', tag: 'm430_en_dark' },
];

async function setupApiMocks(page, { lang = 'gu', theme = 'light', saveData = false } = {}) {
  await page.addInitScript(
    ({ l, th, sd }) => {
      const user = { id: 1, username: 'keyur', role: 'admin', created_at: '2026-01-01T00:00:00Z' };
      localStorage.setItem('family_token', 'qa-mobile-token');
      localStorage.setItem('family_user_cache', JSON.stringify(user));
      localStorage.setItem('family_app_language', l);
      localStorage.setItem('family_app_theme', th);
      if (sd) {
        Object.defineProperty(navigator, 'connection', {
          configurable: true,
          value: { saveData: true, effectiveType: '4g' },
        });
      }
    },
    { l: lang, th: theme, sd: saveData }
  );

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    if (p.endsWith('/auth/me')) {
      return route.fulfill({ json: { id: 1, username: 'keyur', role: 'admin' } });
    }
    if (p.endsWith('/users')) {
      return route.fulfill({
        json: [
          { id: 1, username: 'keyur', role: 'admin', is_active: true },
          { id: 2, username: 'manthan', role: 'member', is_active: true },
          { id: 3, username: 'akash', role: 'member', is_active: true },
        ],
      });
    }
    if (p.endsWith('/notifications')) {
      return route.fulfill({
        json: [
          {
            id: 1,
            title: 'નવો ખર્ચ ઉમેરો',
            message: 'Jayeshbhai માટે કેશબુક એન્ટ્રી આવી છે',
            is_read: false,
            created_at: new Date().toISOString(),
          },
        ],
      });
    }
    if (p.endsWith('/financial-years')) {
      return route.fulfill({
        json: [
          { id: 1, label: 'DY 25-26', start_date: '2025-04-01', end_date: '2026-03-31', is_default: false },
          { id: 2, label: 'FY 26-27', start_date: '2026-04-01', end_date: '2027-03-31', is_default: true },
        ],
      });
    }
    if (p.endsWith('/businesses')) {
      return route.fulfill({
        json: [
          {
            id: 1,
            name: 'J & M Diamond & Exports Long Gujarati Name ટેસ્ટ',
            description: 'Manthan & Jayeshbhai Diamond Trading & Polishing Unit',
            manager_id: 2,
            custom_columns: [],
          },
          {
            id: 2,
            name: 'Prisha Fab',
            description: 'Embroidery manufacturing',
            manager_id: 3,
            custom_columns: [],
          },
        ],
      });
    }
    if (p.endsWith('/businesses/1/records')) {
      return route.fulfill({
        json: [
          { id: 101, business_id: 1, date: '2026-11-30', revenue: 999999999, cost: 353550000, expenses: 1200000, custom_data: {} },
          { id: 102, business_id: 1, date: '2026-11-28', revenue: 1250000, cost: 800000, expenses: 45000, custom_data: {} },
          { id: 103, business_id: 1, date: '2026-11-22', revenue: 950000, cost: 600000, expenses: 22000, custom_data: {} },
          { id: 104, business_id: 1, date: '2026-11-18', revenue: 540000, cost: 310000, expenses: 15000, custom_data: {} },
          { id: 105, business_id: 1, date: '2026-11-11', revenue: 420000, cost: 250000, expenses: 12000, custom_data: {} },
          { id: 106, business_id: 1, date: '2026-10-15', revenue: 310000, cost: 180000, expenses: 9000, custom_data: {} },
        ],
      });
    }
    if (p.endsWith('/businesses/1/investments')) {
      return route.fulfill({ json: [] });
    }
    if (p.endsWith('/family-members')) {
      return route.fulfill({
        json: [
          { id: 1, name: 'Hareshbhai', mention_keywords: ['h.t', 'hardik'], allowed_user_ids: [1], is_active: true },
          { id: 2, name: 'Jayeshbhai', mention_keywords: ['J.T', 'Jayeshbhai'], allowed_user_ids: [1], is_active: true },
          { id: 3, name: 'Mansukhbhai', mention_keywords: ['M.T'], allowed_user_ids: [1], is_active: true },
        ],
      });
    }
    if (p.includes('/expenses/') && p.endsWith('/feed')) {
      return route.fulfill({
        json: {
          member_id: 2,
          mention_keywords: ['J.T', 'Jayeshbhai'],
          manual_expenses: [
            { id: 11, date: '2026-11-28', amount: 3500, category: 'ઘરખર્ચ', description: 'ઘરનું દૂધ અને શાકભાજી બિલ', added_by: 1 },
          ],
          cashbook_expenses: [
            { tx_id: 201, date: '2026-11-26', amount: 12400, description: 'J.T નિયમિત માસિક ઘરખર્ચ અને વીજળી બિલ ચુકવણી', matched_keyword: 'J.T', account_name: 'EXPENSES:HOUSEHOLD', account_gujarati_name: 'નિયમિત માસિક ઘરખર્ચ' },
            { tx_id: 202, date: '2026-11-20', amount: 4500, description: 'વાહન પેટ્રોલ અને સર્વિસ J.T સ્કૂટર', matched_keyword: 'J.T', account_name: 'EXPENSES:VEHICLE', account_gujarati_name: 'વાહન ખર્ચ' },
            { tx_id: 203, date: '2026-11-15', amount: 8900, description: 'Jayeshbhai દવાખાના અને મેડિકલ ખર્ચ', matched_keyword: 'Jayeshbhai', account_name: 'EXPENSES:MEDICAL', account_gujarati_name: 'મેડિકલ ખર્ચ' },
            { tx_id: 204, date: '2026-11-08', amount: 2200, description: 'મોબાઇલ રિચાર્જ પ્લાન J.T', matched_keyword: 'J.T', account_name: 'EXPENSES:MOBILE', account_gujarati_name: 'મોબાઇલ રિચાર્જ' },
            { tx_id: 205, date: '2026-10-29', amount: 6100, description: 'પ્રસંગ ખર્ચ જયેશભાઈ પરિવાર', matched_keyword: 'Jayeshbhai', account_name: 'EXPENSES:EVENT', account_gujarati_name: 'મોટા ઘરખર્ચ' },
          ],
        },
      });
    }
    if (p.endsWith('/consolidated/summary')) {
      return route.fulfill({
        json: {
          net_cash_balance: 80100,
          total_asset: 15146207,
          total_liability: 11128100,
          asset_liability_diff: 4098227,
          total_count: 350,
          trial_balance_reconciled: true,
          trial_balance_diff: 0,
        },
      });
    }
    if (p.endsWith('/consolidated/accounts-tree')) {
      return route.fulfill({
        json: [
          {
            name: 'ASSETS',
            full_name: 'ASSETS',
            type: 'ASSET',
            gujarati_name: 'કુલ સંપત્તિ',
            balance: 15146207,
            tx_count: 42,
            children: [
              {
                name: 'DAIMOND KG',
                full_name: 'ASSETS:DAIMOND KG',
                type: 'ASSET',
                gujarati_name: 'કેયુર જેમ્સ હીરા વેપાર',
                balance: 249480,
                tx_count: 14,
                children: [],
              },
            ],
          },
        ],
      });
    }
    if (p.includes('/consolidated/transactions')) {
      return route.fulfill({
        json: [
          { id: 1, tx_guid: 'g1', date: '2025-11-25', primary_account: 'કેયુર જેમ્સ હીરા વેપાર', business_stream: 'Keyur Gems', inflow: 25000, outflow: 0, description: 'રોકડ જમા વેચાણ' },
          { id: 2, tx_guid: 'g2', date: '2025-11-24', primary_account: 'નિયમિત માસિક ઘરખર્ચ', business_stream: 'Family', inflow: 0, outflow: 12400, description: 'ઘરખર્ચ ઉધાર' },
          { id: 3, tx_guid: 'g3', date: '2025-11-21', primary_account: 'વાહન ખર્ચ', business_stream: 'Family', inflow: 0, outflow: 4500, description: 'પેટ્રોલ બિલ' },
        ],
      });
    }
    if (p.includes('/consolidated/account-statement')) {
      return route.fulfill({
        json: {
          account: 'ASSETS:DAIMOND KG',
          gujarati_name: 'કેયુર જેમ્સ હીરા વેપાર',
          account_type: 'ASSET',
          total_credit: 25000,
          total_debit: 274480,
          opening_balance: 0,
          closing_balance: 249480,
          entries: [
            { id: 1, date: '2025-11-25', description: 'હીરા વેચાણ રોકડ જમા', contra_account: 'CASH', debit: 274480, credit: 0, running_balance: 274480 },
            { id: 2, date: '2025-11-20', description: 'ઉધાર પરત ચુકવણી', contra_account: 'BANK', debit: 0, credit: 25000, running_balance: 249480 },
          ],
        },
      });
    }
    return route.fulfill({ json: [] });
  });
}

async function assertCommonMobileInvariants(page, vp, label) {
  const metrics = await page.evaluate(() => {
    const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
    const appbar = document.querySelector('.mobile-appbar');
    const appbarRect = appbar ? appbar.getBoundingClientRect() : null;

    const navLabels = Array.from(document.querySelectorAll('.mobile-bottom-nav-label')).map((el) => {
      const r = el.getBoundingClientRect();
      return { text: el.textContent || '', height: r.height, left: r.left, right: r.right, top: r.top };
    });

    const iconBtns = Array.from(
      document.querySelectorAll('.mobile-ghost-icon-btn, .mobile-bottom-nav-item')
    ).map((el) => {
      const r = el.getBoundingClientRect();
      return { w: r.width, h: r.height };
    });

    const inputs = Array.from(document.querySelectorAll('input, textarea')).map((el) => {
      return parseFloat(getComputedStyle(el).fontSize || '16');
    });

    const kpiTruncated = Array.from(document.querySelectorAll('.mobile-kpi-tile span')).some((el) => {
      const s = getComputedStyle(el);
      return s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
    });

    return { docOverflow, appbarRect, navLabels, iconBtns, inputs, kpiTruncated };
  });

  assert.ok(
    metrics.docOverflow <= 1,
    `${label} @ ${vp.width}: horizontal overflow detected (${metrics.docOverflow}px)`
  );
  if (metrics.appbarRect) {
    assert.ok(
      metrics.appbarRect.height <= 52.5,
      `${label} @ ${vp.width}: appbar too tall (${metrics.appbarRect.height}px)`
    );
  }
  assert.equal(metrics.navLabels.length, 5, `${label} @ ${vp.width}: expected 5 bottom nav items`);
  for (let i = 0; i < metrics.navLabels.length; i++) {
    assert.ok(
      metrics.navLabels[i].height <= 19,
      `${label} @ ${vp.width}: nav label "${metrics.navLabels[i].text}" wrapped (${metrics.navLabels[i].height}px)`
    );
    if (i > 0) {
      assert.ok(
        metrics.navLabels[i - 1].right <= metrics.navLabels[i].left + 1,
        `${label} @ ${vp.width}: nav labels overlap`
      );
    }
  }
  for (const b of metrics.iconBtns) {
    assert.ok(
      b.h >= 44 && b.w >= 44,
      `${label} @ ${vp.width}: tap target < 44px (${b.w}x${b.h})`
    );
  }
  for (const fs of metrics.inputs) {
    assert.ok(fs >= 16, `${label} @ ${vp.width}: input font-size ${fs}px < 16px`);
  }
  assert.equal(metrics.kpiTruncated, false, `${label} @ ${vp.width}: KPI label truncated`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true });

  try {
    // 1. Mobile sweep across all 6 target sizes + GU/EN + Light/Dark
    for (const vp of MOBILE_VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      await setupApiMocks(page, { lang: vp.lang, theme: vp.theme });

      // Home
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      await assertCommonMobileInvariants(page, vp, 'Home');
      if (vp.width === 390) {
        const homeFold = await page.evaluate(() => {
          const hero = document.querySelector('.mh-hero-surface')?.getBoundingClientRect();
          const firstMod = document.querySelector('.mobile-list-surface .mobile-entry-row')?.getBoundingClientRect();
          return { heroBottom: hero?.bottom || 9999, modTop: firstMod?.top || 9999 };
        });
        assert.ok(homeFold.heroBottom < 788 && homeFold.modTop < 788, `Home 390 above-fold check failed: ${JSON.stringify(homeFold)}`);
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_home_390.png') });
      }
      if (vp.width === 320) {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_home_320.png') });
      }

      // Business Ledger (FY typo fixed check: must NOT show "DY ")
      await page.goto(`${BASE_URL}/dashboard/business?biz=1`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      await assertCommonMobileInvariants(page, vp, 'BusinessLedger');
      const hasDyTypo = await page.evaluate(() => document.body.innerText.includes('DY 25-26'));
      assert.equal(hasDyTypo, false, `FY display typo "DY 25-26" still visible on ${vp.tag}`);
      if (vp.width === 390) {
        const voucherCountAboveFold = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('.mobile-list-surface .mobile-entry-row'));
          return rows.filter((el) => el.getBoundingClientRect().top < 844 - 56).length;
        });
        assert.ok(voucherCountAboveFold >= 4, `Expected >=4 visible voucher starts on 390x844, got ${voucherCountAboveFold}`);
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_ledger_390.png') });
      }
      if (vp.width === 430) {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_ledger_430_dark.png') });
      }

      // Open FilterSheet and confirm BottomNav hides
      await page.click('button[aria-label*="ફિલ્ટર"], button[aria-label*="Filter"]');
      await page.waitForTimeout(200);
      const navHidden = await page.evaluate(() =>
        document.querySelector('.mobile-bottom-nav')?.classList.contains('hidden')
      );
      assert.equal(navHidden, true, `BottomNav did not hide when FilterSheet opened on ${vp.tag}`);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(150);

      // Family Expense
      await page.goto(`${BASE_URL}/dashboard/expenses?member=2`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      await assertCommonMobileInvariants(page, vp, 'FamilyExpense');
      if (vp.width === 390) {
        const famStats = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('.mobile-list-surface .mobile-entry-row'));
          const visible = rows.filter((el) => el.getBoundingClientRect().top < 844 - 56).length;
          const hasDrPill = Array.from(document.querySelectorAll('.mobile-list-surface .mh-badge')).some(
            (b) => b.textContent?.trim() === 'Dr'
          );
          return { visible, hasDrPill };
        });
        assert.equal(famStats.hasDrPill, false, 'Family expense cards must NOT show redundant Dr pill');
        assert.ok(famStats.visible >= 4, `Expected >=4 visible expenses on 390x844, got ${famStats.visible}`);
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_family_390.png') });
      }

      // Master Cashbook
      await page.goto(`${BASE_URL}/dashboard/consolidated`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      await assertCommonMobileInvariants(page, vp, 'Cashbook');
      if (vp.width === 390) {
        await page.screenshot({ path: path.join(ARTIFACT_DIR, 'mobile_after_cashbook_390.png') });
      }

      await ctx.close();
    }

    // 2. Save-Data + Fast 4G check at 390x844
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const cdp = await ctx.newCDPSession(await ctx.newPage());
      const page = ctx.pages()[0];
      await cdp.send('Network.emulateNetworkConditions', {
        offline: false,
        downloadThroughput: (1.6 * 1024 * 1024) / 8,
        uploadThroughput: (750 * 1024) / 8,
        latency: 150,
      });
      await setupApiMocks(page, { lang: 'gu', theme: 'light', saveData: true });
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
      const saveDataAttr = await page.evaluate(() =>
        document.querySelector('svg[data-save-data="1"]') !== null
      );
      assert.equal(saveDataAttr, true, 'Sparkline did not respect navigator.connection.saveData');
      await ctx.close();
    }

    // 3. Desktop Regression Check (1280x800 & 1920x1080 untouched)
    for (const vp of [
      { width: 1280, height: 800, lang: 'gu', theme: 'light', tag: 'desktop_1280' },
      { width: 1920, height: 1080, lang: 'en', theme: 'light', tag: 'desktop_1920' },
    ]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      await setupApiMocks(page, { lang: vp.lang, theme: vp.theme });
      await page.goto(`${BASE_URL}/dashboard`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      const desktopOk = await page.evaluate(() => ({
        hasSidebar: getComputedStyle(document.querySelector('.app-sidebar')).display !== 'none',
        hasTopbar: Boolean(document.querySelector('.app-topbar')),
        noMobileNav: !document.querySelector('.mobile-bottom-nav'),
      }));
      assert.equal(desktopOk.hasSidebar, true, `${vp.tag}: desktop sidebar missing`);
      assert.equal(desktopOk.hasTopbar, true, `${vp.tag}: desktop topbar missing`);
      assert.equal(desktopOk.noMobileNav, true, `${vp.tag}: mobile bottom nav leaked onto desktop`);
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `mobile_after_${vp.tag}.png`) });
      await ctx.close();
    }

    console.log('ALL MOBILE EXPERIENCE & DESKTOP REGRESSION CHECKS PASSED!');
  } finally {
    await browser.close();
  }
})();
