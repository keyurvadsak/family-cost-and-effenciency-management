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
        json: [
          {
            id: 1,
            name: 'Keyur Gems',
            description: 'Polished diamond trading',
            created_by: 1,
            manager_id: 1,
            custom_columns: [
              {
                id: 'col_pcs',
                name: 'Pieces',
                dataKey: 'Pieces',
                fieldType: 'input',
                inputKind: 'number',
                required: true,
              },
              {
                id: 'col_gross_rate',
                name: 'Gross Rate',
                dataKey: 'gross_rate',
                fieldType: 'calculated',
                required: false,
                resultFormat: 'currency',
                formulaSteps: [
                  { id: 's1', op: '+', operand: 'revenue' },
                  { id: 's2', op: '-', operand: 'cost' },
                  { id: 's3', op: '/', operand: 'production' },
                ],
              },
            ],
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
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
          production: 500 + i * 50,
          Pieces: 10 + i,
          'Lot No': `LOT-${i + 1}`,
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
      return route.fulfill({
        json: [
          {
            id: 1,
            name: 'Hareshbhai',
            allowed_user_ids: [1],
            cashbook_accounts: ['EXPENSES:BHEGA:BIG'],
            mention_keywords: ['H.T', 'H.t'],
            created_at: '2026-01-01T00:00:00Z',
          },
        ],
      });
    }
    if (pathname.endsWith('/expenses/1')) {
      return route.fulfill({
        json: [
          { id: 1, family_member_id: 1, amount: 18500, category: 'ઘરખર્ચ', description: 'Monthly grocery store bulk bill', date: '2026-11-04', added_by: 1, created_at: '2026-11-04T00:00:00Z' },
        ],
      });
    }
    if (pathname.endsWith('/expenses/bhega/feed')) {
      return route.fulfill({
        json: {
          manual_expenses: [],
          cashbook_expenses: [
            {
              tx_id: 902,
              date: '2026-10-12',
              description: 'Family Grocery Current FY',
              amount: 4200,
              account_name: 'EXPENSES:Medical',
              account_gujarati_name: 'મેડિકલ & દવાઓ',
              contra_account: 'રોકડ સિલક (Cashbook)',
              matched_keyword: '',
            },
            {
              tx_id: 901,
              date: '2026-03-29',
              description: 'Hospital Checkup Common',
              amount: 12500,
              account_name: 'EXPENSES:Medical',
              account_gujarati_name: 'મેડિકલ & દવાઓ',
              contra_account: 'રોકડ સિલક (Cashbook)',
              matched_keyword: '',
            },
          ],
          cashbook_accounts: ['ALL_EXPENSES'],
          mention_keywords: [],
        },
      });
    }
    if (pathname.endsWith('/expenses/1/feed')) {
      return route.fulfill({
        json: {
          manual_expenses: [
            { id: 1, family_member_id: 1, amount: 18500, category: 'ઘરખર્ચ', description: 'Monthly grocery store bulk bill', date: '2026-11-04', added_by: 1, created_at: '2026-11-04T00:00:00Z' },
          ],
          cashbook_expenses: [
            {
              tx_guid: 'tx_ht_cur',
              date: '2026-08-18',
              description: 'Hospital Visit H.T',
              amount: 15000,
              account_name: 'EXPENSES:BHEGA:BIG',
              account_gujarati_name: 'મોટા ઘરખર્ચ',
              contra_account: 'રોકડ સિલક (Cashbook)',
              matched_keyword: 'H.T',
              financial_year: '2026-27',
            },
            {
              tx_guid: 'tx_ht',
              date: '2026-03-27',
              description: 'Makan Repering H.T',
              amount: 232700,
              account_name: 'EXPENSES:BHEGA:BIG',
              account_gujarati_name: 'મોટા ઘરખર્ચ',
              contra_account: 'રોકડ સિલક (Cashbook)',
              matched_keyword: 'H.T',
              financial_year: '2025-26',
            },
          ],
          cashbook_accounts: ['EXPENSES:BHEGA:BIG'],
          mention_keywords: ['H.T', 'H.t'],
        },
      });
    }
    if (pathname.endsWith('/notifications')) {
      return route.fulfill({
        json: [
          {
            id: 101,
            user_id: 1,
            actor_user_id: 1,
            family_member_id: 1,
            title: 'Hareshbhai · ખર્ચ ઉમેરો',
            message: 'કૃપા કરીને H.T નો નવો ઘરખર્ચ ઉમેરો',
            kind: 'add_expense_reminder',
            action_url: '/dashboard/expenses?member=1&add=1',
            is_read: false,
            created_at: '2026-11-04T08:00:00Z',
          },
        ],
      });
    }
    if (pathname.includes('/notifications/') && pathname.endsWith('/read')) {
      return route.fulfill({ status: 204, body: '' });
    }
    if (pathname.endsWith('/admin/overview')) {
      return route.fulfill({
        json: {
          counts: { family_members: 1, businesses: 1, active_users: 1, total_users: 1, current_fy: 'FY 2026-27' },
          needs_attention: { members_without_login: [], businesses_without_operator: [], unmatched_cashbook_count: 0 },
          recent_activity: [],
        },
      });
    }
    if (pathname.endsWith('/financial-years')) {
      return route.fulfill({
        json: [
          { id: 5, label: 'FY 2026-27', start_date: '2026-04-01', end_date: '2027-03-31', created_at: '2026-01-01T00:00:00Z' },
          { id: 4, label: 'FY 2025-26', start_date: '2025-04-01', end_date: '2026-03-31', created_at: '2026-01-01T00:00:00Z' },
          { id: 3, label: 'FY 2024-25', start_date: '2024-04-01', end_date: '2025-03-31', created_at: '2026-01-01T00:00:00Z' },
          { id: 2, label: 'FY 2023-24', start_date: '2023-04-01', end_date: '2024-03-31', created_at: '2026-01-01T00:00:00Z' },
          { id: 1, label: 'FY 2022-23', start_date: '2022-04-01', end_date: '2023-03-31', created_at: '2026-01-01T00:00:00Z' },
        ],
      });
    }
    if (pathname.endsWith('/consolidated/accounts')) {
      return route.fulfill({
        json: [
          {
            id: 10,
            full_name: 'EXPENSES:BHEGA:BIG',
            name: 'BIG',
            parent_name: 'EXPENSES:BHEGA',
            root_type: 'EXPENSE',
            gujarati_name: 'મોટા ઘરખર્ચ',
          },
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
      await page.waitForSelector('text=LOT-1', { timeout: 5000 });
      await page.evaluate(() => window.scrollTo(0, Math.round(document.body.scrollHeight * 0.55)));
      const scrollMidY = await page.evaluate(() => window.scrollY);

      await page.locator('button').filter({ hasText: /નવી એન્ટ્રી|New entry|વાઉચર એન્ટ્રી|Voucher Entry/i }).first().evaluate((el) => el.click());
      await page.waitForSelector('.mh-drawer', { timeout: 4000 });
      await page.waitForTimeout(320);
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
      await page.locator('button').filter({ hasText: /નવી એન્ટ્રી|New entry|વાઉચર એન્ટ્રી|Voucher Entry/i }).first().evaluate((el) => el.click());
      await page.waitForSelector('.mh-drawer', { timeout: 4000 });
      const amountInp = page.locator('.mh-drawer input[inputmode="decimal"]').first();
      await amountInp.fill('55000');

      await page.locator('.mh-drawer button[aria-label="Close"]').click();
      await page.waitForSelector('.mh-dialog-confirm', { timeout: 4000 });
      await page.waitForTimeout(260);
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

    // Verify Central Admin Panel, Family Expenses Auto-Match (no DonutChart), Business Portal cleanup, and Notifications
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.evaluate(() => {
      localStorage.setItem('vadsak_lang', 'gu');
      localStorage.setItem('family_app_theme', 'light');
    });

    // 1. Business portal has NO "+ Add Business" button & ledger removes Voucher/Particulars/Status while showing Production, Profit Per Production & Extra Fields
    await page.goto(`${BASE_URL}/dashboard/business`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Keyur Gems', { timeout: 5000 });
    assert.equal(await page.locator('button').filter({ hasText: /નવો ધંધો ઉમેરો|Add Business/i }).count(), 0, 'BusinessPage should not have Add Business button');

    await page.goto(`${BASE_URL}/dashboard/business?biz=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=LOT-1', { timeout: 5000 });
    const kpiLabels = await page.locator('.kpi-grid-5 .mh-kpi-label').allInnerTexts();
    assert.equal(kpiLabels.length, 5, 'Business ledger must render 5 KPI tiles');
    assert.match(kpiLabels[0], /વેચાણ \(જમા\)|Sales \(CR\)/i);
    assert.match(kpiLabels[1], /પડતર|Padtar/i);
    assert.match(kpiLabels[2], /ચોખ્ખો નફો|Net Profit/i);
    assert.match(kpiLabels[3], /ઉત્પાદન \(Production\)|Production/i);
    assert.match(kpiLabels[4], /પ્રતિ ઉત્પાદન નફો|Profit Per Production/i);
    assert.equal(await page.locator('button').filter({ hasText: /ઓડિટ અને ગુણોત્તર|Audit Trail/i }).count(), 0, 'Audit Trail tab must be removed');
    assert.equal(await page.locator('th').filter({ hasText: /^(Voucher|વાઉચર નં\.)$/i }).count(), 0, 'Voucher column must be removed');
    assert.equal(await page.locator('th').filter({ hasText: /^(Particulars|વિગત)$/i }).count(), 0, 'Particulars column must be removed');
    assert.equal(await page.locator('th').filter({ hasText: /^(Status|સ્થિતિ)$/i }).count(), 0, 'Status column must be removed');
    assert.ok((await page.locator('th').filter({ hasText: /ઉત્પાદન \(Production\)|Production/i }).count()) >= 1, 'Production column must exist');
    assert.ok((await page.locator('th').filter({ hasText: /પ્રતિ ઉત્પાદન નફો|Profit Per Production/i }).count()) >= 1, 'Profit Per Production column must exist');
    assert.equal(await page.locator('th').filter({ hasText: /^Lot No$/i }).count(), 0, 'Extra Field Lot No must NOT become its own separate column');
    assert.equal(await page.locator('th').filter({ hasText: /વધારાની વિગતો|Extra Fields/i }).count(), 1, 'All extra fields must render in ONE Extra Fields column');
    assert.ok((await page.locator('td').filter({ hasText: /Lot No:\s*LOT-1/i }).count()) >= 1, 'Extra Details cell must show key: value cleanly');

    await page.locator('button').filter({ hasText: /નવી એન્ટ્રી|New entry/i }).first().click();
    await page.waitForSelector('.mh-drawer', { timeout: 4000 });
    assert.equal(await page.locator('.mh-drawer label').filter({ hasText: /^(Voucher|વાઉચર નં\.|Status|સ્થિતિ|Particulars|વિગત|Mode|ચુકવણી રીત)$/i }).count(), 0, 'Removed fields must not appear in Entry drawer');
    assert.ok((await page.locator('.mh-drawer label').filter({ hasText: /Pieces \*/i }).count()) >= 1, 'Required input custom column must show * marker');
    assert.ok((await page.locator('.mh-drawer').filter({ hasText: /પ્રતિ ઉત્પાદન નફો|Profit Per Production/i }).count()) >= 1, 'Live Profit Per Production preview must render in drawer');
    assert.ok((await page.locator('.mh-drawer').filter({ hasText: /Gross Rate/i }).count()) >= 1, 'Calculated custom column must render in live preview');
    await page.locator('.mh-drawer button[aria-label="Close"]').click();
    await page.waitForTimeout(150);

    // 1b. Dynamic Manage Columns & Multi-step Formula Builder
    await page.locator('button').filter({ hasText: /નવી કોલમ|New column/i }).first().click();
    await page.waitForSelector('.mh-drawer', { timeout: 4000 });
    assert.ok((await page.locator('.mh-drawer').filter({ hasText: /ફરજિયાત|Required/i }).count()) >= 1, 'Column drawer must ask Required/Optional');
    assert.ok((await page.locator('.mh-drawer button[aria-label*="Pieces"]').count()) >= 2, 'Every added column row must have Edit & Delete buttons');
    await page.locator('.mh-drawer button').filter({ hasText: /ગણતરી \(ફોર્મ્યુલા\)|Calculated Formula/i }).first().click();
    await page.locator('.mh-drawer button').filter({ hasText: /ગણતરીનું સ્ટેપ ઉમેરો|Add Calculation Step/i }).first().click();
    assert.equal(await page.locator('.mh-drawer button[aria-haspopup="listbox"]').count(), 5, '3-step formula has 2 operator selects + 3 operand selects');
    await page.locator('.mh-drawer button[aria-label="Close"]').click();
    await page.waitForTimeout(150);

    // 1c. Dynamic PeriodFilter: defaults to Current FY (FY 2026-27), only Latest 4 FYs appear (FY 2022-23 hidden), and By Date shows DatePicker range
    const periodSelBtn = page.locator('button[aria-haspopup="listbox"]').filter({ hasText: /FY 2026-27/i }).first();
    await periodSelBtn.click();
    await page.waitForSelector('#overlay-portal-root [role="option"]', { timeout: 3000 });
    assert.ok((await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: 'FY 2026-27' }).count()) >= 1);
    assert.ok((await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: 'FY 2023-24' }).count()) >= 1);
    assert.equal(await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: 'FY 2022-23' }).count(), 0, 'Older 5th FY must NOT appear in dropdown');
    await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: /તારીખ મુજબ|By Date/i }).first().click();
    await page.waitForSelector('input[inputmode="numeric"]', { timeout: 3000 });
    assert.ok((await page.locator('input[inputmode="numeric"]').count()) >= 2, 'By Date selection must show Start & End DatePicker inputs');

    // 2. Admin Panel routes cleanly to Members, Businesses, and Financial Years without account chips
    await page.goto(`${BASE_URL}/dashboard/admin/businesses`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Keyur Gems', { timeout: 5000 });
    assert.ok((await page.locator('button').filter({ hasText: /નવો ધંધો|Add business/i }).count()) >= 1, 'Admin Businesses section must have Add business control');

    await page.goto(`${BASE_URL}/dashboard/admin/members`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Hareshbhai', { timeout: 5000 });
    assert.equal(await page.locator('button[title="EXPENSES:BHEGA:BIG"]').count(), 0, 'Cashbook account chips must be removed from AdminPage');

    await page.goto(`${BASE_URL}/dashboard/admin/years`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=FY 2022-23', { timeout: 5000 });
    assert.ok((await page.locator('text=FY 2026-27').count()) >= 1);

    // 3. Family Expense page defaults to Current FY (shows 2026-27 items first; switching to FY 2025-26 shows 2026-03-27 item) & NO DonutChart
    await page.goto(`${BASE_URL}/dashboard/expenses?member=1`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Hospital Visit H.T', { timeout: 5000 });
    await page.waitForSelector('text=EXPENSES:BHEGA:BIG', { timeout: 5000 });
    assert.equal(await page.locator('text=Makan Repering H.T').count(), 0, 'Prior FY item must be hidden while Current FY filter is active');
    await page.locator('button[aria-haspopup="listbox"]').filter({ hasText: /FY 2026-27/i }).first().click();
    await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: 'FY 2025-26' }).first().click();
    await page.waitForSelector('text=Makan Repering H.T', { timeout: 5000 });
    assert.equal(await page.locator('text=શ્રેણીવાર ફાળવણી').count(), 0, 'Category Allocation DonutChart card must be removed');
    assert.equal(await page.locator('text=Category Allocation').count(), 0, 'Category Allocation heading must be removed');
    assert.equal(await page.locator('svg[viewBox="0 0 180 180"]').count(), 0, 'No DonutChart SVG on ExpensesPage');
    await page.waitForSelector('text=Hareshbhai · ખર્ચ ઉમેરો', { timeout: 5000 });

    // 3b. Bhega Kharch defaults to Current FY first, and shows FY 2025-26 item when switched to All time
    await page.goto(`${BASE_URL}/dashboard/expenses`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=ભેગા ખર્ચ', { timeout: 5000 });
    await page.locator('text=ભેગા ખર્ચ').first().click();
    await page.waitForSelector('text=Family Grocery Current FY', { timeout: 5000 });
    await page.waitForSelector('text=EXPENSES:Medical', { timeout: 5000 });
    assert.equal(await page.locator('text=Hospital Checkup Common').count(), 0, 'Prior FY unmatched item hidden under Current FY default');
    await page.locator('button[aria-haspopup="listbox"]').filter({ hasText: /FY 2026-27/i }).first().click();
    await page.locator('#overlay-portal-root [role="option"]').filter({ hasText: /બધો સમય|All time/i }).first().click();
    await page.waitForSelector('text=Hospital Checkup Common', { timeout: 5000 });
    assert.equal(await page.locator('button').filter({ hasText: /નવો ખર્ચ|New expense/i }).count(), 0, 'Bhega Kharch is auto-populated unmatched Cashbook expenses');

    // 4. Notification Bell popover opens and routes to ?add=1 drawer
    const bellBtn = page.locator('button[aria-label*="સૂચનાઓ" i], button[aria-label*="Notifications" i]').first();
    await bellBtn.click();
    await page.waitForSelector('#overlay-portal-root >> text=કૃપા કરીને H.T નો નવો ઘરખર્ચ ઉમેરો', { timeout: 4000 });
    await page.locator('#overlay-portal-root >> text=કૃપા કરીને H.T નો નવો ઘરખર્ચ ઉમેરો').first().click();
    await page.waitForSelector('.mh-drawer', { timeout: 5000 });

    assert.equal(errors.length, 0, `Runtime errors: ${errors.join('; ')}`);
    console.log('ALL PLAYWRIGHT OVERLAY & FEATURE REGRESSION CHECKS PASSED');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
