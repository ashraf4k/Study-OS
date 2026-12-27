#!/usr/bin/env python3
"""Local-only smoke tests. Requires Python Playwright and Chromium; no external account is used."""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4174/'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='ar')
    context.route('https://www.gstatic.com/**', lambda route: route.abort())
    context.route('https://fonts.googleapis.com/**', lambda route: route.abort())
    context.route('https://fonts.gstatic.com/**', lambda route: route.abort())
    context.add_init_script("""(() => {
      localStorage.setItem('studyos_guest', '1');
      localStorage.setItem('studyos_guide', '1');
      class TestNotification { static permission = 'granted'; static requestPermission(){ return Promise.resolve('granted'); } }
      window.Notification = TestNotification;
    })()""")
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(600)
    page.locator('[data-act=more]').click()
    page.locator('[data-act=go][data-p=subjects]').click()
    page.locator('[data-form=subject] [name=name]').fill('مادة اختبار')
    page.locator('[data-form=subject] button').click()
    assert page.evaluate('S.subs.length') == 1
    page.locator('[data-act=go][data-p=focus]').click()
    page.evaluate("""() => {
      window.__timerCalls = [];
      window.studyOSScheduleTimerNotification = (...args) => { __timerCalls.push(['schedule', ...args]); };
      window.studyOSCancelTimerNotification = () => { __timerCalls.push(['cancel']); };
      S.prefs = {...S.prefs, notifications:true};
    }""")
    page.locator('[data-act=start]').click()
    page.locator('[data-act=pause]').click()
    assert page.evaluate('S.timer.end') is None
    assert 'متوقف' in page.title()
    page.locator('[data-act=pause]').click()
    assert page.evaluate('S.timer.end > Date.now()')
    page.locator('[data-act=cancel]').click()
    calls = page.evaluate('window.__timerCalls.map(x => x[0])')
    assert calls == ['schedule', 'cancel', 'schedule', 'cancel'], calls
    page.evaluate("""() => {
      S.timer = { s: 0, total: 43200, left: 43200, end: null };
      save();
    }""")
    page.reload(wait_until='domcontentloaded')
    page.wait_for_timeout(500)
    assert page.evaluate('S.timer.total') == 43200
    assert page.evaluate('S.timer.left') == 43200
    page.evaluate("""() => { S.timer = null; save(); }""")
    page.locator('[data-act=more]').click()
    page.locator('[data-act=go][data-p=settings]').click()
    assert page.locator('.settings-section').count() == 5
    assert page.locator('[data-pref=studyReminder]').count() == 1
    assert page.locator('[data-pref=motivation]').count() == 1
    assert page.locator('.legal-links a').count() == 3
    for legal in ('privacy.html', 'terms.html', 'data-deletion.html'):
        response = page.request.get(BASE + legal)
        assert response.status == 200, (legal, response.status)
        assert len(response.text()) > 100, legal
    palette = page.locator('[data-pref=palette]')
    assert palette.locator('option').count() >= 5
    palette.select_option('green')
    assert page.evaluate('S.prefs.palette') == 'green'
    assert page.locator('html').get_attribute('data-palette') == 'green'
    page.locator('[data-pref=motivation]').uncheck()
    assert page.evaluate('S.prefs.motivation') is False
    page.locator('.settings-actions [data-act=theme]').click()
    assert page.locator('html').evaluate("el => el.classList.contains('dark')")
    assert page.locator('html').get_attribute('data-palette') == 'green'
    page.locator('.settings-actions [data-act=theme]').click()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'mobile page overflow'
    page.screenshot(path='/tmp/madar-mobile-settings.png', full_page=True)
    assert page.locator('[data-act=lang]').count() == 1
    page.locator('[data-act=lang]').click()
    assert page.get_by_role('heading', name='Notifications & reminders').count() == 1
    assert page.locator('#q').get_attribute('aria-label') == 'Quick search'
    page.locator('[data-act=go][data-p=home]').click()
    assert page.locator('.motivation-note').count() == 0
    page.locator('[data-act=more]').click()
    page.locator('[data-act=go][data-p=settings]').click()
    page.locator('[data-pref=motivation]').check()
    assert page.evaluate('S.prefs.motivation') is True
    page.evaluate("""() => {
      const now = new Date();
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const dateString = iso(date);
      const time = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      S.subs[0].lecs[0].att = dateString; S.subs[0].lecs[0].r = [null,null,null];
      S.slots = [{ id: 12345, s: 0, day: (now.getDay() + 1) % 7, time, min: 25 }];
      S.prefs = {...S.prefs, notifications:true, studyReminder:false, reviewReminder:true, reviewTime:time};
      localStorage.removeItem('studyos_reminders_sent_v1');
      window.__notices = [];
      window.studyOSNotify = async (title, opts) => { __notices.push({title, ...opts}); return true; };
    }""")
    page.evaluate('window.studyOSCheckReminders()')
    page.wait_for_timeout(300)
    notices = page.evaluate('window.__notices')
    assert len(notices) == 2, notices
    assert any('#focus' in x['data']['url'] for x in notices)
    assert any('#review' in x['data']['url'] for x in notices)
    page.evaluate('window.studyOSCheckReminders()')
    page.wait_for_timeout(150)
    assert len(page.evaluate('window.__notices')) == 2, 'notifications duplicated'
    page.wait_for_function("window.studyOSSWRegistrationPromise && navigator.serviceWorker.getRegistration().then(r => !!r && !!r.active)", timeout=10000)
    sw = page.evaluate("""async () => {
      const names = await caches.keys();
      const cache = await caches.open('studyos-v14');
      const theme = await cache.match(new URL('studyos-theme.css', location.href).href);
      const legalCached = await Promise.all(['privacy.html', 'terms.html', 'data-deletion.html'].map(path =>
        cache.match(new URL(path, location.href).href).then(response => !!response)));
      return {names, themeCached: !!theme, legalCached};
    }""")
    assert 'studyos-v14' in sw['names'] and sw['themeCached'] and all(sw['legalCached']), sw
    page.set_viewport_size({'width': 1440, 'height': 900})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'desktop page overflow'
    assert not errors, errors
    print('PASS: mobile and desktop layouts; saved palette and motivation; legal links and cached pages; settings-only language toggle; timer restore and pause/resume/cancel; reminder delivery and deduplication; Service Worker v14 theme cache')
    browser.close()
