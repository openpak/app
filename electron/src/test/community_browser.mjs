// Bundle a fixture client in memory. All external requests stay blocked in fixture mode.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
try {
  if (process.env.COMMUNITY_STAGING_URL) {
    const url = new URL(process.env.COMMUNITY_STAGING_URL);
    assert.equal(url.protocol, 'https:');
    const page = await browser.newPage();
    await page.goto(url.href);
    await page.getByLabel('Email or handle').waitFor();
    await page.close();
  }

  const result = await build({
    stdin: {
      contents: `import { createRoot } from 'react-dom/client';
        import App from './src/App';
        import { DemoOpenPakClient } from './src/api/mock';
        import './src/styles/mobile.css';
        createRoot(document.getElementById('root')).render(<App clientOverride={new DemoOpenPakClient()} />);`,
      resolveDir: process.cwd(), loader: 'tsx',
    },
    define: { 'import.meta.env': 'window.fixtureEnv', 'process.env.NODE_ENV': '"production"' },
    format: 'esm', jsx: 'automatic', write: false, bundle: true, minify: true,
    outdir: 'fixture', loader: { '.svg': 'dataurl', '.png': 'dataurl', '.woff2': 'dataurl' },
  });
  const errors = [];
  for (const [width, height] of [[1440, 900], [768, 1024], [390, 844], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(7500);
    page.on('pageerror', (err) => { console.error(err.message); errors.push(err.message); });
    await page.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if (url.origin === 'https://openpak.org' && url.pathname === '/titles/icon/0100152000022000')
        return route.fulfill({ path: 'public/stickers/pakka-race.png' });
      if (url.origin !== 'https://fixture.invalid') return route.abort();
      if (url.pathname === '/') return route.fulfill({ contentType: 'text/html',
        body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/app.css"><div id="root"></div><script type="module" src="/app.js"></script>' });
      if (url.pathname === '/stickers/pakka-race.png') return route.fulfill({ path: 'public/stickers/pakka-race.png' });
      const file = result.outputFiles.find((item) => url.pathname === '/app.' + item.path.split('.').pop());
      return file ? route.fulfill({ contentType: url.pathname.endsWith('.js') ? 'text/javascript' : 'text/css', body: Buffer.from(file.contents) }) : route.abort();
    });
    await page.addInitScript(() => {window.fixtureEnv = {DEV:true,MODE:'test',BASE_URL:'/',VITE_COMPANION_ONLY:location.search==='?native'?'true':'false'}});
    await page.goto('https://fixture.invalid/', { waitUntil: 'domcontentloaded' });
    await page.getByRole('navigation', { name: 'Companion navigation' }).waitFor();
    await page.getByRole('button', { name: 'Return to Community' }).click();
    const status = page.locator('.connection-status');
    await status.waitFor();
    const header = page.locator('.app-header').first();
    const original = await header.screenshot({ animations: 'disabled' });
    await page.context().setOffline(true);
    await page.locator('.connection-status.is-offline').waitFor();
    await page.context().setOffline(false);
    await page.locator('.connection-status.is-live').waitFor();
    const restored = await header.screenshot({ animations: 'disabled' });
    assert.ok(original.equals(restored), 'Header changed after reconnection at ' + width);
    const bounds = await status.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width);
    if (width === 390) {
      // Open Preferences via You -> Settings on phone layout and verify the
      // settings body overflows and scrolls cleanly.
      await page.locator('.app-mobile-tabbar ion-tab-button[tab="you"]').click();
      await page.locator('.m-you-settings').click();
      const prefsDialog = page.getByRole('dialog', { name: 'Preferences' });
      await prefsDialog.waitFor();
      const scrollCheck = await prefsDialog.locator('.modal-body').evaluate((el) => {
        const before = el.scrollTop;
        const overflow = el.scrollHeight - el.clientHeight;
        el.scrollTop = 200;
        const after = el.scrollTop;
        const style = window.getComputedStyle(el);
        const layoutStyle = window.getComputedStyle(el.closest('.prefs-layout'));
        return {
          before,
          after,
          overflow,
          clientHeight: el.clientHeight,
          scrollHeight: el.scrollHeight,
          overflowY: style.overflowY,
          layoutDisplay: layoutStyle.display,
          layoutDirection: layoutStyle.flexDirection,
        };
      });
      assert.equal(scrollCheck.layoutDisplay, 'flex', 'Preferences layout must be flex on cold start');
      assert.equal(scrollCheck.layoutDirection, 'column', 'Preferences layout must stack on phone width');
      assert.equal(scrollCheck.overflowY, 'auto', 'Preferences body must allow vertical scrolling');
      assert.ok(scrollCheck.overflow > 100, 'Preferences body should overflow on phone viewport: ' + JSON.stringify(scrollCheck));
      assert.ok(scrollCheck.after > scrollCheck.before, 'Preferences body failed to scroll: ' + JSON.stringify(scrollCheck));
      await page.keyboard.press('Escape');
      await prefsDialog.waitFor({ state: 'hidden' });
    }
    if (width === 1440) {
      const nav = page.getByRole('complementary', { name: 'Primary navigation' });
      await nav.getByText('Friends', { exact: true }).click();
      await page.getByRole('button', { name: /View marta’s lobbies/ }).click();
      await page.getByText(/in-game friends menu/).waitFor();
      const session = await page.context().newCDPSession(page);
      const measure = async () => {
        await session.send('HeapProfiler.collectGarbage');
        return session.send('Runtime.getHeapUsage');
      };
      const cycle = async () => {
        await page.keyboard.press('Control+k');
        await page.getByRole('dialog', { name: 'Quick Switcher' }).waitFor();
        await page.keyboard.press('Escape');
        await page.getByRole('dialog', { name: 'Quick Switcher' }).waitFor({ state: 'hidden' });
      };
      await cycle();
      const start = await measure();
      for (let i = 0; i < 15; i++) await cycle();
      const end = await measure();
      const delta = end.usedSize - start.usedSize;
      console.log('Heap delta after 15 dialog cycles', delta);
      assert.ok(delta < 8 * 1024 * 1024);
    }
    if (width === 390) await page.locator('.app-mobile-tabbar ion-tab-button[tab="home"]').click();
    await page.getByRole('button', {name:'Companion', exact:true}).click();
    const tabs = page.getByRole('navigation', { name: 'Companion navigation' });
    await tabs.waitFor();
    for (const label of ['Home', 'Invitations', 'Titles', 'Account']) {
      await tabs.getByRole('button', { name: new RegExp('^' + label) }).click();
      await tabs.locator('[aria-current="page"]').filter({ hasText:label }).waitFor();
      if (label === 'Account') await page.getByText('Preview profile').waitFor();
      const clipped = await page.locator('.cp-nav, .cp-bar, .cp-page').evaluateAll(elements =>
        elements.filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className));
      assert.deepEqual(clipped, [], 'Overflow at ' + width + ' on ' + label + ': ' + clipped);
    }
    await page.getByRole('button', {name:'Return to Community'}).click();
    await tabs.waitFor({state:'hidden'});
    if (width === 390) await page.setViewportSize({width:320,height:680});
    await page.goto('https://fixture.invalid/?native');
    await tabs.waitFor();
    assert.equal(await tabs.getByRole('button').count(),5);
    await page.getByText('Recently played').waitFor();
    assert.equal(await page.locator('.cp-community,.app-sidebar,.app-mobile-tabbar').count(),0);
    const capture = async (label) => {
      const dir = process.env.COMPANION_SCREENSHOT_DIR;
      if (width === 390 && dir && label !== 'Invitations') {
        // Keep the 320px layout checks independent of the catalogue captures.
        const prior = page.viewportSize();
        await page.setViewportSize({ width, height });
        try {
          await page.screenshot({ path: join(dir, label.toLowerCase() + '.png'), animations: 'disabled' });
        } finally {
          await page.setViewportSize(prior);
        }
      }
    };
    for(const label of ['Invitations','Titles','Saves','Account','Home']){
      if(label==='Invitations') await page.locator('.cp-shortcuts').getByText(label,{exact:true}).click();
      else await tabs.getByRole('button',{name:label,exact:true}).click();
      if(label==="Invitations") {
        await page.locator(".invitation-row").first().waitFor();
        assert.equal(await page.locator(".cp-native ion-tab-bar").count(), 0);
      }
      if (label === 'Saves') {
        await page.locator('.sv-hero-kpis').waitFor();
        const rows = page.locator('.sv-rows .cp-link');
        await rows.nth(1).waitFor();
        const [first, second] = await rows.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect()));
        assert.ok(second.top >= first.bottom && first.width === second.width);
        assert.match(await rows.first().innerText(), /Switch · Harbor/);
        assert.match(await rows.first().innerText(), /2 backups/);
        await rows.first().click();
        await page.getByRole('dialog', { name: 'Mario Kart 8 Deluxe backup history' }).waitFor();
        await page.getByLabel('Close backup history').click();
      }
      if (label === 'Titles') {
        await page.getByRole('searchbox', { name: 'Search titles' }).waitFor();
        const art = page.locator('.cp-grid .cp-link > span:first-child');
        await art.first().waitFor();
        const cover = page.locator('.cp-grid .cp-link img').first();
        await cover.waitFor();
        assert.equal(await cover.evaluate(img => getComputedStyle(img).objectFit), 'contain');
        const sizes = await art.evaluateAll(nodes => nodes.map(n => [n.offsetWidth, n.offsetHeight]));
        assert.ok(sizes.every(([w,h]) => w === 64 && h === w), 'Stretched game art at ' + width);
      }
      if(label==='Account') {
        await page.getByText('Parental controls',{exact:true}).waitFor();
        await capture(label);
        const privateDetails=page.getByRole('button',{name:'Private details'});
        assert.equal(await page.getByText('SW-4821-1904-3312').count(),0);
        await privateDetails.click();
        await page.getByRole('button',{name:'Show Switch friend code'}).click();
        await page.getByText('SW-4821-1904-3312').waitFor();
        await privateDetails.click();
        await page.getByText('Achievements',{exact:true}).click();
        await page.getByText('First finish').waitFor();
        await page.getByText('PS3 trophies · 84 earned').waitFor();
        await page.locator('.cp-native .cp-bar [aria-label="Back"]').click();
        await privateDetails.waitFor();
      }
      if(label==='Home'){
        await page.getByText('Lobbies',{exact:true}).click();
        await page.getByRole('region',{name:'Find players'}).waitFor();
        await page.locator('.cp-native .cp-bar [aria-label="Back"]').click();
      }
      if(label==='Home') await page.getByText('Recently played').waitFor();
      const clipped=await page.locator('.cp-nav,.cp-bar,.cp-page,.cp-shortcuts').evaluateAll(elements=>elements.filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.className));
      if (label !== 'Account') await capture(label);
      assert.deepEqual(clipped,[], 'Companion overflow at '+width+' on '+label+': '+clipped);
    }
    if (width===390) {
      await tabs.getByRole('button',{name:/^Friends/}).click();
      const filter=page.getByRole('combobox',{name:'Friends filter'});
      await filter.selectOption('all');
      await page.locator('.cp-contact').first().waitFor();
      await capture('Friends');
      assert.equal(await page.locator('.cp-bar button:has(.lucide-gift)').count(), 0);
      assert.equal(await page.getByRole('button', {name: /rewards/i}).count(), 0);
    }
    await page.getByRole('button',{name:'Messages',exact:true}).click();
    await page.locator('.cp-native .cp-bar [aria-label="Back"]').click();
    await page.getByText('Recently played').waitFor();
    assert.equal(await page.locator('.app-sidebar,.app-mobile-tabbar').count(),0);
    console.log('Layout, native Companion and reconnect passed', width, height);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
