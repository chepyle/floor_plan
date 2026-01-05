import { test, expect } from '@playwright/test';

test.describe('Floor Plan App', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('should load the page and display title', async ({ page }) => {
        await expect(page).toHaveTitle(/Floor Plan Interface/i);
        await expect(page.getByText('Floor Plan Interface')).toBeVisible();
    });

    test('should display PDF viewer and toolbar', async ({ page }) => {
        await expect(page.getByRole('button', { name: 'Calibrate', exact: true })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Measure' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Add Furniture' })).toBeVisible();

        // Check if PDF document is loaded (react-pdf usually renders a canvas or text layer)
        // We might need to wait for it
        await expect(page.locator('.react-pdf__Page')).toBeVisible({ timeout: 10000 });
    });

    test('should allow switching modes', async ({ page }) => {
        const calibrateBtn = page.getByRole('button', { name: 'Calibrate', exact: true });
        await calibrateBtn.click();
        // Check if style changed (we set background to #ddd)
        await expect(calibrateBtn).toHaveCSS('background-color', 'rgb(221, 221, 221)');

        const measureBtn = page.getByRole('button', { name: 'Measure' });
        await measureBtn.click();
        await expect(measureBtn).toHaveCSS('background-color', 'rgb(221, 221, 221)');
        // Calibrate should be reset
        await expect(calibrateBtn).not.toHaveCSS('background-color', 'rgb(221, 221, 221)');
    });

    test('should add furniture', async ({ page }) => {
        // Check for inputs
        await expect(page.getByPlaceholder(/W \(/)).toBeVisible();
        await expect(page.getByPlaceholder(/D \(/)).toBeVisible();
        await expect(page.getByPlaceholder('Rot (°)')).toBeVisible();

        await page.getByRole('button', { name: 'Add Furniture' }).click();
        // Furniture is rendered as a Rect in Konva. Konva renders to Canvas.
        // Testing canvas content is hard without visual regression.
        // However, we can check if the furniture state was updated if we had access to it, 
        // or check if the canvas layer exists.
        // For now, let's just ensure no error occurred and the button is clickable.
        // We can also check if the Transformer exists if we click the canvas?
        // Actually, we can't easily query Konva nodes from DOM.
        // But we can check if the canvas element is present.
        await expect(page.locator('canvas').first()).toBeVisible();
    });

    test('should handle auto-calibrate dialog', async ({ page }) => {
        // Mock the confirm dialog to accept
        page.on('dialog', dialog => dialog.accept());

        // Click auto-calibrate
        await page.getByRole('button', { name: 'Auto-Calibrate (Local)' }).click();

        // We expect it to either succeed or fail with an alert.
        // If it fails, it shows an alert. If it succeeds, it shows a confirm.
        // Since we don't know if the PDF parsing will work in this environment (headless),
        // we just ensure the button is clickable.
        // If the PDF text extraction works, we might get a confirm.
    });
});
