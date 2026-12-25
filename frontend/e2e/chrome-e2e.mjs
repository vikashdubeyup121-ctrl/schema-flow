import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const BASE_URL = process.env.E2E_BASE_URL || 'http://localhost:5173';
const HEADLESS = process.env.HEADLESS !== 'false';

async function run() {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: HEADLESS,
  });

  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  const results = [];
  const step = async (name, fn) => {
    process.stdout.write(`• ${name}... `);
    await fn();
    console.log('PASS');
    results.push(name);
  };

  try {
    // 1. First-visit Zomato Demo & Driver.js Auto-Start Tour
    await step('Loads Zomato Demo on / and auto-starts driver.js tour', async () => {
      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      await page.waitForSelector('.react-flow__node', { timeout: 10000 });

      // Check Zomato tables + enums + records + note
      for (const label of ['users', 'restaurants', 'orders', 'order_status', 'payment_status', 'Zomato Architecture Tip']) {
        await page.getByText(label, { exact: true }).first().waitFor({ timeout: 5000 });
      }
      await page.getByRole('button', { name: /Records \(2\)/i }).waitFor({ timeout: 5000 });

      // Driver.js tour should auto-start
      const popover = page.locator('.driver-popover.schemaflow-tour-popover');
      await popover.waitFor({ state: 'visible', timeout: 5000 });
      await page.locator('.driver-popover-next-btn').click();
      await page.locator('.driver-popover-close-btn').click();
      await popover.waitFor({ state: 'hidden', timeout: 5000 });
    });

    // 2. Light / Dark theme toggle & contrast consistency
    await step('Toggles Light & Dark theme consistently including CodeMirror', async () => {
      const themeBtn = page.getByRole('button', { name: 'Toggle theme' });
      await themeBtn.click();
      await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'light');
      const lightBg = await page.locator('.cm-editor').evaluate((el) => getComputedStyle(el).backgroundColor);
      assert.notEqual(lightBg, 'rgb(40, 44, 52)', 'CodeMirror must not stay dark in light mode');

      await themeBtn.click();
      await page.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    });

    // 3. Features modal & tour replay
    await step('Opens Features modal (with green diff highlight) and replays tour', async () => {
      await page.locator('[data-tour="features-btn"]').click();
      await page.getByText('What SchemaFlow Offers').waitFor({ state: 'visible' });
      await page.getByText(/green outline\/bar/i).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: /Take Interactive Tour/i }).click();

      const popover = page.locator('.driver-popover.schemaflow-tour-popover');
      await popover.waitFor({ state: 'visible', timeout: 5000 });
      await page.locator('.driver-popover-close-btn').click();
      await popover.waitFor({ state: 'hidden', timeout: 5000 });
    });

    // 4. Enum hover preview & Records hover + inline expand
    await step('Shows Enum values on column hover and Records on hover/click', async () => {
      // Fit view so all nodes are comfortably inside viewport
      await page.getByRole('button', { name: /Fit View/i }).click();
      await page.waitForTimeout(400);

      // Hover enum badge on orders.status
      const statusBadge = page.locator('.react-flow__node-table').filter({ hasText: 'orders' }).getByText('ORDER_STATUS!').first();
      await statusBadge.hover();
      await page.getByText('Enum: order_status').waitFor({ state: 'visible', timeout: 3000 });
      await page.getByText('delivered').first().waitFor({ state: 'visible' });

      // Hover and click Records (2) on restaurants
      const recordsBtn = page.getByRole('button', { name: /Records \(2\)/i });
      await recordsBtn.hover();
      await page.getByText('Sample Records (2)').waitFor({ state: 'visible', timeout: 3000 });
      await recordsBtn.click();
      await page.getByText('Truffles').first().waitFor({ state: 'visible', timeout: 3000 });
    });

    // 5. Smooth mouse-wheel zoom (must not jump straight to 200% or 10%)
    await step('Mouse-scroll Ctrl+Wheel zooms smoothly without jumping to 200%/10%', async () => {
      const pane = page.locator('.react-flow__pane');
      const box = await pane.boundingBox();
      assert(box, 'ReactFlow pane bounding box required');

      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      const beforeZoomText = await page.locator('span').filter({ hasText: /^\d+%$/ }).first().innerText();
      const beforeZoom = parseInt(beforeZoomText, 10);

      await page.keyboard.down('Control');
      await page.mouse.wheel(0, -100);
      await page.waitForTimeout(150);
      const afterInText = await page.locator('span').filter({ hasText: /^\d+%$/ }).first().innerText();
      const afterIn = parseInt(afterInText, 10);
      assert(afterIn > beforeZoom && afterIn < 200, `Expected smooth zoom in between ${beforeZoom}% and 200%, got ${afterIn}%`);

      await page.mouse.wheel(0, 100);
      await page.waitForTimeout(150);
      await page.keyboard.up('Control');
      const afterOutText = await page.locator('span').filter({ hasText: /^\d+%$/ }).first().innerText();
      const afterOut = parseInt(afterOutText, 10);
      assert(afterOut < afterIn && afterOut > 10, `Expected smooth zoom out between 10% and ${afterIn}%, got ${afterOut}%`);
    });

    // 6. Export SQL / Prisma modal on Demo
    await step('Exports Zomato schema to Prisma & PostgreSQL from Menu', async () => {
      await page.locator('[data-tour="workspace-menu"] button').first().click();
      await page.getByRole('button', { name: /Export SQL \/ Prisma/i }).click();
      await page.getByText('Export Schema').waitFor({ state: 'visible' });
      await page.getByText('model Restaurants').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'PostgreSQL' }).click();
      await page.getByText(/CREATE TABLE "restaurants"/).waitFor({ state: 'visible' });
      // Close export modal
      await page.locator('.fixed.inset-0 button').first().click();
    });

    // 7. Forgiving DBML editor keeps rendering valid tables even with syntax errors & optional refs
    await step('Forgiving DBML editor renders valid tables & ?> refs despite broken lines', async () => {
      const editor = page.locator('.cm-content');
      await editor.click();
      await page.keyboard.press('Meta+a');
      await page.keyboard.press('Backspace');
      const testDsl = `Table alpha {\n  id int [pk]\n}\nTable beta {\n  id int [pk]\n  alpha_id int\n  broken_incomplete_line\n}\nRef: beta.alpha_id ?> alpha.id`;
      await page.keyboard.insertText(testDsl);
      await page.waitForTimeout(900);

      await page.getByTestId('rf__node-table-alpha').waitFor({ state: 'visible', timeout: 5000 });
      await page.getByTestId('rf__node-table-beta').waitFor({ state: 'visible', timeout: 5000 });
      await page.getByText('0..N:1').first().waitFor({ state: 'visible', timeout: 5000 });
    });

    // 8. Save & Sign in popup + /login -> Try live sandbox flow
    await step('Save prompts sign-in & /login sandbox links open /demo cleanly', async () => {
      await page.locator('[data-tour="save-or-signin"]').click();
      await page.getByText('Sign in to continue').waitFor({ state: 'visible' });
      await page.getByRole('button', { name: /Keep exploring demo/i }).click();

      await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
      await page.getByText('Sign in to SchemaFlow').waitFor({ state: 'visible' });
      await page.getByRole('link', { name: /Try live sandbox/i }).click();
      await page.waitForURL('**/demo', { timeout: 5000 });
      await page.locator('.react-flow__node-table').first().waitFor({ state: 'visible', timeout: 5000 });
    });

    assert.equal(pageErrors.length, 0, `Unexpected page errors: ${pageErrors.join('; ')}`);
    console.log(`\nAll ${results.length} Google Chrome E2E checks passed with 0 page errors!`);
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('\nChrome E2E failed:', err);
  process.exit(1);
});
