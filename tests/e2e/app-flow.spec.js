// @ts-check
const { test, expect, makeComparisons, blockClipboardImages, recordClipboardImages } = require('./fixtures');

/**
 * Helper: wait for the app to fully initialize.
 * The app uses a 500ms setTimeout on window load before creating KanyeRankerApp,
 * so we wait for the start button to become interactive as the ready signal.
 */
async function waitForAppReady(page) {
  // Wait for the landing screen to be visible and start button to be present
  await page.locator('#landing-screen.active').waitFor({ state: 'visible', timeout: 15000 });
  await page.locator('#start-ranking').waitFor({ state: 'visible', timeout: 15000 });
  // Wait for the app instance to be available (songs loaded)
  await page.waitForFunction(() => {
    return window.kanyeApp && window.kanyeApp.songs && window.kanyeApp.songs.length > 0;
  }, { timeout: 15000 });
}

// ============================================================
// Landing Page
// ============================================================
test.describe('Landing page loads', () => {
  test('page title contains Kanye Ranker', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await expect(page).toHaveTitle(/Kanye Ranker/i);
  });

  test('start button is visible and enabled', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    const startBtn = page.locator('#start-ranking');
    await expect(startBtn).toBeVisible();
    await expect(startBtn).toBeEnabled();
    await expect(startBtn).toContainText('START');
  });

  test('landing screen is visible', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    const landing = page.locator('#landing-screen');
    await expect(landing).toBeVisible();
    await expect(landing).toHaveClass(/active/);
  });

  test('about and FAQ start closed and open one at a time', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    const about = page.locator('.about-section');
    await about.scrollIntoViewIfNeeded();
    await expect(about).toBeVisible();

    // The text is in the page for search engines, just not shown yet
    const lead = page.locator('.about-lead');
    const faq = page.locator('.about-faq');
    await expect(lead).toBeHidden();
    await expect(faq).toBeHidden();

    const rows = about.locator('summary');
    await expect(rows).toHaveText(['ABOUT KANYE RANKER', 'FAQ']);
    for (const row of await rows.all()) {
      expect((await row.boundingBox()).height).toBeGreaterThanOrEqual(44);
    }

    await rows.nth(1).click();
    await expect(faq).toBeVisible();
    await expect(lead).toBeHidden();

    await rows.nth(0).click();
    await expect(lead).toBeVisible();

    // Footer must not overlap the new section
    const aboutBox = await about.boundingBox();
    const footerBox = await page.locator('.app-footer').boundingBox();
    expect(footerBox.y).toBeGreaterThanOrEqual(aboutBox.y + aboutBox.height);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('about section hides once ranking starts', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await expect(page.locator('.about-section')).toBeHidden();
  });
});

// ============================================================
// Start Ranking Flow
// ============================================================
test.describe('Start ranking flow', () => {
  test('clicking start transitions to comparison screen', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);

    await page.locator('#start-ranking').click();

    // Comparison screen should appear (app has ~300ms of setup delays)
    const comparisonScreen = page.locator('#comparison-screen');
    await expect(comparisonScreen).toBeVisible({ timeout: 5000 });

    // Landing screen should be hidden
    const landingScreen = page.locator('#landing-screen');
    await expect(landingScreen).not.toBeVisible();
  });

  test('two song cards are displayed with titles', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();

    // Wait for comparison to load
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    // Wait for song titles to populate
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    const songA = page.locator('#song-a');
    const songB = page.locator('#song-b');
    await expect(songA).toBeVisible();
    await expect(songB).toBeVisible();

    // Titles should be populated with real song names
    const titleA = page.locator('#song-title-a');
    const titleB = page.locator('#song-title-b');
    await expect(titleA).not.toBeEmpty();
    await expect(titleB).not.toBeEmpty();
  });

  test('song cards are clickable (choose mechanism)', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // The .btn-choose buttons are hidden via CSS; the entire song card is clickable
    const cardA = page.locator('#song-a');
    const cardB = page.locator('#song-b');
    await expect(cardA).toBeVisible();
    await expect(cardB).toBeVisible();

    // Verify cards have cursor:pointer (confirming clickability)
    const cursorA = await cardA.evaluate(el => getComputedStyle(el).cursor);
    const cursorB = await cardB.evaluate(el => getComputedStyle(el).cursor);
    expect(cursorA).toBe('pointer');
    expect(cursorB).toBe('pointer');
  });

  test('skip button is visible', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });

    await expect(page.locator('#skip-comparison')).toBeVisible();
  });

  test('progress counter shows initial value', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });

    // After starting, completed comparisons is 0; the display shows current comparison count
    const counter = page.locator('#current-comparison');
    await expect(counter).toBeVisible();
    // Initial value is "0" (zero completed comparisons)
    await expect(counter).toHaveText('0');
  });
});

// ============================================================
// Making Comparisons
// ============================================================
test.describe('Making comparisons', () => {
  test('clicking a song card loads the next comparison', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Click on the album art inside card A (avoids hitting links/preview buttons)
    await page.locator('#song-a .album-art').click();
    await page.waitForTimeout(500);

    // The comparison screen should still be visible (not results)
    await expect(page.locator('#comparison-screen')).toBeVisible();

    // Counter should show 1 completed comparison
    const counter = page.locator('#current-comparison');
    await expect(counter).toHaveText('1');
  });

  test('progress counter increments with each comparison', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Make 3 comparisons and check counter after each
    for (let expected = 1; expected <= 3; expected++) {
      await page.waitForFunction(() => !window.kanyeApp?.isProcessingChoice, { timeout: 5000 });
      await page.locator('#song-a .album-art').click();
      await page.waitForTimeout(400);
      const counter = page.locator('#current-comparison');
      await expect(counter).toHaveText(String(expected));
    }
  });

  test('can make multiple comparisons in sequence', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Make 8 comparisons alternating between card A and card B
    for (let i = 0; i < 8; i++) {
      const cardSelector = i % 2 === 0 ? '#song-a .album-art' : '#song-b .album-art';
      await page.waitForFunction(() => !window.kanyeApp?.isProcessingChoice, { timeout: 5000 });
      await page.locator(cardSelector).click();
      await page.waitForTimeout(350);
    }

    // After 8 comparisons, counter should show 8
    await expect(page.locator('#current-comparison')).toHaveText('8');
    // Should still be on comparison screen
    await expect(page.locator('#comparison-screen')).toBeVisible();
  });
});

// ============================================================
// Skip Functionality
// ============================================================
test.describe('Skip functionality', () => {
  test('clicking skip loads the next comparison', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Record current songs
    const titleABefore = await page.locator('#song-title-a').textContent();
    const titleBBefore = await page.locator('#song-title-b').textContent();

    // Skip
    await page.locator('#skip-comparison').click();
    await page.waitForTimeout(500);

    // Should still be on comparison screen
    await expect(page.locator('#comparison-screen')).toBeVisible();

    // At least one song should have changed (new pair loaded)
    const titleAAfter = await page.locator('#song-title-a').textContent();
    const titleBAfter = await page.locator('#song-title-b').textContent();
    const songsChanged =
      titleABefore !== titleAAfter || titleBBefore !== titleBAfter;
    expect(songsChanged).toBe(true);
  });
});

// ============================================================
// Early Exit to Results
// ============================================================
test.describe('Early exit to results', () => {
  test('show results button is locked before 20 comparisons', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    const showResultsBtn = page.locator('#show-results');
    await expect(showResultsBtn).toBeDisabled();
    await expect(showResultsBtn).toHaveClass(/btn-locked/);
  });

  test('show results button unlocks after 20 comparisons and navigates to results', async ({ page }) => {
    test.setTimeout(120_000); // This test makes many comparisons

    // Record Clarity calls (the fixture already blocks the real tag)
    await page.addInitScript(() => {
      window.__clarityScreens = [];
      window.clarity = (...args) => {
        if (args[0] === 'set' && args[1] === 'screen') window.__clarityScreens.push(args[2]);
      };
    });

    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Make 22 comparisons (threshold is 20)
    await makeComparisons(page, 22);

    // Show results button should now be enabled
    const showResultsBtn = page.locator('#show-results');
    await expect(showResultsBtn).toBeEnabled({ timeout: 5000 });
    await expect(showResultsBtn).not.toHaveClass(/btn-locked/);

    // Click to view results
    await showResultsBtn.click();
    await page.waitForTimeout(500);

    // Results screen should appear
    const resultsScreen = page.locator('#results-screen');
    await expect(resultsScreen).toBeVisible({ timeout: 5000 });

    // Top songs list should be populated
    const topSongs = page.locator('#top-songs .result-item');
    await expect(topSongs.first()).toBeVisible({ timeout: 5000 });
    const songCount = await topSongs.count();
    expect(songCount).toBeGreaterThanOrEqual(1);
    expect(songCount).toBeLessThanOrEqual(10);

    // Album rankings should be shown
    const topAlbums = page.locator('#top-albums .result-item');
    await expect(topAlbums.first()).toBeVisible({ timeout: 5000 });

    // Albums on screen must match what export and share use
    const shownAlbums = await page.locator('#top-albums .result-item .result-title').allTextContents();
    const sharedAlbums = await page.evaluate(() =>
      window.kanyeApp.getTopAlbums().slice(0, 5).map(a => a.album.name)
    );
    expect(shownAlbums.map(t => t.trim())).toEqual(sharedAlbums);

    // Each screen change is tagged in Clarity
    const screens = await page.evaluate(() => window.__clarityScreens);
    expect(screens).toEqual(expect.arrayContaining(['comparison', 'results']));
    expect(screens[screens.length - 1]).toBe('results');
  });
});

// ============================================================
// Results Sharing
// ============================================================
test.describe('Results sharing', () => {
  // share-integrated.js replaces the static Save buttons with these share sections
  const sections = [
    { container: '#song-share-buttons-container', shareType: 'songs' },
    { container: '#album-share-buttons-container', shareType: 'albums' },
  ];

  for (const { container, shareType } of sections) {
    test(`${shareType} share buttons render and track share_clicked`, async ({ page }) => {
      test.setTimeout(120_000); // Needs 20 comparisons to unlock results

      await page.goto('/');
      await waitForAppReady(page);
      await page.locator('#start-ranking').click();
      await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
      await makeComparisons(page, 20);
      await page.locator('#show-results').click();
      await expect(page.locator('#results-screen')).toBeVisible({ timeout: 5000 });

      const copyText = page.locator(`${container} button`, { hasText: 'Copy Text' });
      await expect(copyText).toBeVisible({ timeout: 5000 });

      // gtag is suppressed on localhost, so spy on the tracking call itself
      await page.evaluate(() => {
        window.__shareTracked = [];
        const original = window.analytics.trackShareClicked.bind(window.analytics);
        window.analytics.trackShareClicked = (...args) => {
          window.__shareTracked.push(args);
          return original(...args);
        };
      });

      await copyText.click();
      await page.waitForFunction(() => window.__shareTracked.length > 0, { timeout: 5000 });

      const tracked = await page.evaluate(() => window.__shareTracked);
      expect(tracked).toEqual([['copy-text', shareType]]);
    });
  }

  // The bar that follows the Top 10. Mobile projects use Web Share, so they only check where it sits.
  async function openResults(page) {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await makeComparisons(page, 20);
    await page.locator('#show-results').click();
    await expect(page.locator('#results-screen')).toBeVisible({ timeout: 5000 });
  }
  const isMobileProject = name => /Mobile|Android|iPad/.test(name);

  test('share bar is on screen as soon as the Top 10 is, and covers no other button at the end', async ({ page }) => {
    test.setTimeout(120_000);
    await openResults(page);
    await page.clock.runFor(1000); // Let the share scripts finish rebuilding the page
    await page.locator('#top-songs').evaluate(el => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY));
    const bar = page.locator('#share-top-songs');
    await expect(bar).toBeInViewport({ ratio: 1 });
    expect((await bar.boundingBox()).height).toBeGreaterThanOrEqual(44);

    // Scrolled past the list, it rests under the last song
    await page.locator('#albums-header').evaluate(el => el.scrollIntoView());
    const lastSong = await page.locator('#top-songs .result-item').last().boundingBox();
    expect((await bar.boundingBox()).y).toBeGreaterThanOrEqual(lastSong.y + lastSong.height);
  });

  test('share bar copies the Top 10 image on desktop and tracks it', async ({ page }, testInfo) => {
    test.skip(isMobileProject(testInfo.project.name), 'Mobile projects use Web Share');
    test.setTimeout(120_000);
    await recordClipboardImages(page);
    await openResults(page);
    await page.evaluate(() => {
      window.__completed = [];
      window.analytics.trackShareCompleted = (...args) => window.__completed.push(args);
    });
    const bar = page.locator('#share-top-songs');
    await bar.click();
    await expect(bar).toHaveText(/Copied/, { timeout: 15000 });
    expect(await page.evaluate(() => window.__copiedImages)).toEqual(['image/png']);
    expect(await page.evaluate(() => window.__completed)).toEqual([['copied', 'songs']]);
    await page.clock.runFor(3100);
    await expect(bar).toHaveText(/Share my Top 10/);
  });

  test('share bar downloads the image when the clipboard refuses it', async ({ page }, testInfo) => {
    test.skip(isMobileProject(testInfo.project.name), 'Mobile projects use Web Share');
    test.setTimeout(120_000);
    await blockClipboardImages(page);
    await openResults(page);
    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15000 }),
      page.locator('#share-top-songs').click(),
    ]);
    expect(download.suggestedFilename()).toBe('kanye-ranking-songs.png');
  });
});

// ============================================================
// Listen: Spotify links and Copy tracklist
// ============================================================
test.describe('Results listening links', () => {
  test('each Top 10 song links to Spotify and the tracklist copies in rank order', async ({ page }) => {
    test.setTimeout(120_000); // Needs 20 comparisons to unlock results

    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await makeComparisons(page, 20);
    await page.locator('#show-results').click();
    await expect(page.locator('#results-screen')).toBeVisible({ timeout: 5000 });

    const rows = page.locator('#top-songs .result-item');
    await expect(rows).toHaveCount(10);

    // Spotify link per row: open.spotify.com, new tab, at least one 44px dimension
    const links = page.locator('#top-songs .spotify-btn');
    await expect(links).toHaveCount(10);
    for (let i = 0; i < 10; i++) {
      const link = links.nth(i);
      await expect(link).toHaveAttribute('href', /^https:\/\/open\.spotify\.com\/track\/[A-Za-z0-9]+$/);
      await expect(link).toHaveAttribute('target', '_blank');
      const box = await link.boundingBox();
      expect(box.width >= 44 || box.height >= 44, `Spotify link ${i + 1} is ${box.width}x${box.height}`).toBe(true);
    }

    // Capture the clipboard write (reading the clipboard back isn't supported in every browser)
    await page.evaluate(() => {
      window.__copied = null;
      navigator.clipboard.writeText = text => { window.__copied = text; return Promise.resolve(); };
    });
    await page.locator('#copy-tracklist').click();
    await page.waitForFunction(() => window.__copied !== null, { timeout: 5000 });

    const copied = await page.evaluate(() => window.__copied);
    const expected = await page.evaluate(() =>
      window.kanyeApp.ui.displayedTopSongs.map(s => `Kanye West - ${s.title}`).join('\n')
    );
    expect(copied).toBe(expected);
    expect(copied.split('\n')).toHaveLength(10);
  });
});

// ============================================================
// Back Button
// ============================================================
test.describe('Back button', () => {
  test('back button appears after making comparisons and reverts on click', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    // Make 3 comparisons so back button is visible regardless of viewport
    await makeComparisons(page, 3);

    // Wait for the counter to reflect all 3 completed comparisons
    await expect(page.locator('#current-comparison')).toHaveText('3', { timeout: 5000 });

    // Back button should now be visible
    const backBtn = page.locator('#back-button');
    await expect(backBtn).toBeVisible({ timeout: 5000 });

    // Click back
    await backBtn.click();
    await page.waitForTimeout(600);

    // Counter should have decremented from 3 to 2
    const counterAfter = await page.locator('#current-comparison').textContent();
    const countAfter = parseInt(counterAfter || '0', 10);
    expect(countAfter).toBe(2);

    // Should still be on the comparison screen
    await expect(page.locator('#comparison-screen')).toBeVisible();
  });

  test('undo restores ratings and re-shows the same pair', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForFunction(
      () => document.getElementById('song-title-a')?.textContent?.length > 0,
      { timeout: 5000 }
    );

    await makeComparisons(page, 2);
    await expect(page.locator('#current-comparison')).toHaveText('2', { timeout: 5000 });

    // Capture the pair and every rating as the third comparison is shown
    const before = await page.evaluate(() => ({
      titleA: document.getElementById('song-title-a').textContent,
      titleB: document.getElementById('song-title-b').textContent,
      ratings: Object.fromEntries(window.kanyeApp.songRatings)
    }));

    await makeComparisons(page, 1);
    await expect(page.locator('#current-comparison')).toHaveText('3', { timeout: 5000 });
    await page.waitForFunction(() => !window.kanyeApp.isProcessingChoice, { timeout: 5000 });

    await page.locator('#back-button').click();
    await expect(page.locator('#current-comparison')).toHaveText('2', { timeout: 5000 });

    const after = await page.evaluate(() => ({
      titleA: document.getElementById('song-title-a').textContent,
      titleB: document.getElementById('song-title-b').textContent,
      ratings: Object.fromEntries(window.kanyeApp.songRatings),
      pairings: window.kanyeApp.pairings.length,
      index: window.kanyeApp.currentPairIndex
    }));

    expect(after.titleA).toBe(before.titleA);
    expect(after.titleB).toBe(before.titleB);
    expect(after.ratings).toEqual(before.ratings);
    expect(after.pairings).toBe(after.index + 1);
  });

  test('restart clears undo history', async ({ page }) => {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await makeComparisons(page, 3);
    await page.waitForFunction(() => !window.kanyeApp.isProcessingChoice, { timeout: 5000 });

    await page.evaluate(() => window.kanyeApp.restart());

    const state = await page.evaluate(() => ({
      history: window.kanyeApp.backButton.history.length,
      stored: localStorage.getItem('comparison-history')
    }));
    expect(state.history).toBe(0);
    expect(state.stored).toBeNull();
    await expect(page.locator('#back-button')).not.toBeVisible();
  });
});

// Visitors kept ranking long past the unlock and left without ever opening their results
// (Clarity, Dec 2026). At the unlock the button, the progress message and one notification
// point to the results; none of them stops the ranking.
test.describe('Results nudge at the unlock', () => {
  async function rankTo(page, count) {
    await page.goto('/');
    await waitForAppReady(page);
    await page.locator('#start-ranking').click();
    await page.locator('#comparison-screen').waitFor({ state: 'visible', timeout: 5000 });
    await makeComparisons(page, count);
  }

  test('nothing points to results before the unlock', async ({ page }) => {
    await rankTo(page, 19);

    await expect(page.locator('#show-results .btn-text')).toHaveText("I'm Done - Show Results");
    await expect(page.locator('#show-results')).not.toHaveClass(/results-ready/);
    await expect(page.locator('.progress-results-link')).toHaveCount(0);
    await expect(page.locator('.results-ready-toast')).toHaveCount(0);
  });

  test('at 20 picks the button, the progress message and a notification point to the Top 10', async ({ page }) => {
    await rankTo(page, 20);

    const button = page.locator('#show-results');
    await expect(button).toBeEnabled();
    await expect(button).toHaveClass(/results-ready/);
    await expect(button.locator('.btn-text')).toHaveText('See my Top 10');
    await expect(page.locator('#progress-message')).toContainText('Your Top 10 is ready');
    await expect(page.locator('.progress-results-link')).toBeVisible();

    const toast = page.locator('.results-ready-toast');
    await expect(toast).toBeVisible();
    await expect(toast).toContainText('Your Top 10 is ready');
    await expect(toast).toBeInViewport({ ratio: 1 });

    // It is a notification, not a stop: the next pick goes through underneath it
    await makeComparisons(page, 1);
    await expect(page.locator('#current-comparison')).toHaveText('21');
    await expect(page.locator('#comparison-screen')).toHaveClass(/active/);

    // And it leaves on its own
    await page.clock.runFor(8000);
    await expect(toast).toHaveCount(0);
  });

  test('the progress link opens results, and coming back to ranking says nothing new', async ({ page }) => {
    await rankTo(page, 20);
    await page.evaluate(() => {
      window.__nudges = [];
      window.analytics.trackResultsNudgeClicked = (...args) => window.__nudges.push(args);
    });

    await page.locator('.progress-results-link').click();
    await expect(page.locator('#results-screen')).toHaveClass(/active/, { timeout: 5000 });
    expect(await page.evaluate(() => window.__nudges)).toEqual([['progress_link', 20, 'songs']]);

    await page.clock.runFor(8000);
    await page.locator('#continue-ranking').click();
    await expect(page.locator('#comparison-screen')).toHaveClass(/active/, { timeout: 5000 });
    await expect(page.locator('#show-results .btn-text')).toHaveText('See my Top 10');
    await expect(page.locator('.results-ready-toast')).toHaveCount(0);
  });

  test('the notification opens results, but not in the instant it appears', async ({ page }) => {
    await rankTo(page, 19);
    await page.evaluate(() => {
      window.__nudges = [];
      window.analytics.trackResultsNudgeClicked = (...args) => window.__nudges.push(args);
    });

    // Hold the page's clock still for the 20th pick, so "the instant it appears" is the same on a
    // slow browser: the notification shows 500ms into the pick's 600ms, and the tap lands 100ms
    // after it by the page's clock however long the tap really takes. In real time the tap came
    // about 530ms after it on Chrome and past the 700ms on Mobile Safari in CI.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await makeComparisons(page, 1);
    const toast = page.locator('.results-ready-toast');
    await expect(toast).toBeVisible();
    await toast.click();
    await expect(page.locator('#comparison-screen')).toHaveClass(/active/);
    await expect(toast).toBeVisible();
    expect(await page.evaluate(() => window.__nudges)).toEqual([]);

    await page.clock.runFor(800);
    await toast.click();
    await expect(page.locator('#results-screen')).toHaveClass(/active/, { timeout: 5000 });
    expect(await page.evaluate(() => window.__nudges)).toEqual([['unlock_toast', 20, 'songs']]);
  });
});
