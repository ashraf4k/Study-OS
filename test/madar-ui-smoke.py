#!/usr/bin/env python3
"""Mobile/desktop and offline regression test; run a local server on port 4174 first."""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4174/'
ASSETS = ['madar-nav.css', 'madar-nav.js', 'madar-interactions.css', 'madar-interactions.js', 'madar-transitions.css', 'madar-transitions.js']

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, locale='ar')
    context.route('https://www.gstatic.com/**', lambda r: r.abort())
    context.route('https://fonts.googleapis.com/**', lambda r: r.abort())
    context.route('https://fonts.gstatic.com/**', lambda r: r.abort())
    context.add_init_script("localStorage.setItem('studyos_guest','1');localStorage.setItem('studyos_guide','1')")
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)))
    page.goto(BASE, wait_until='domcontentloaded')
    page.wait_for_timeout(800)

    def check_pin(selector):
        page.wait_for_timeout(450)
        info = page.evaluate('''selector => {
          const pin=document.querySelector('#navIndicator'), target=document.querySelector(selector);
          const icon=target.querySelector('svg'), label=target.querySelector('span:not(.badge)');
          const a=pin.getBoundingClientRect(), b=icon.getBoundingClientRect();
          return { dx: Math.abs((a.left+a.width/2)-(b.left+b.width/2)), dy: Math.abs((a.top+a.height/2)-(b.top+b.height/2)), opacity: getComputedStyle(pin).opacity, labelWidth: label.getBoundingClientRect().width, text: target.innerText, aria: target.getAttribute('aria-current') };
        }''', selector)
        assert info['dx'] < 3 and info['dy'] < 3 and float(info['opacity']) > .9, info
        assert info['labelWidth'] <= 2 and info['aria'] == 'page', info
        return info

    check_pin('#nav [data-p=home]')
    centers = []
    for route in ['subjects', 'focus', 'review', 'home']:
        page.locator(f'#nav [data-p={route}]').click()
        assert page.url.endswith('#' + route), page.url
        check_pin(f'#nav [data-p={route}]')
        centers.append(page.locator('#navIndicator').bounding_box()['x'])
    assert len({round(x) for x in centers}) == 4, centers
    assert page.locator('#moreBtn svg circle').count() == 3
    page.locator('#moreBtn').click()
    assert page.locator('.side').evaluate("el=>el.classList.contains('open')")
    assert page.locator('#foot [data-p=settings] svg use').get_attribute('href') == '#gear'
    assert page.locator('symbol#gear path').count() >= 1
    page.locator('#foot [data-p=settings]').click()
    check_pin('#moreBtn')
    assert page.locator('.settings-section').count() == 5
    page.locator('.settings-actions [data-act=theme]').click()
    assert page.locator('html').evaluate("el=>el.classList.contains('dark')")
    page.screenshot(path='/tmp/madar-final-dark.png')
    page.locator('.settings-actions [data-act=theme]').click()
    page.locator('[data-pref=motion]').uncheck()
    assert page.locator('html').evaluate("el=>el.classList.contains('no-motion')")
    page.locator('#nav [data-p=subjects]').click()
    check_pin('#nav [data-p=subjects]')
    assert page.locator('#navIndicator').evaluate("el=>getComputedStyle(el).transitionDuration") in ('0s', '0s, 0s')
    name = page.locator('[data-form=subject] [name=name]')
    count = page.locator('[data-form=subject] [name=count]')
    name.fill('مادة اختبار')
    count.fill('41')
    assert count.get_attribute('aria-invalid') == 'true'
    assert name.get_attribute('aria-describedby') != count.get_attribute('aria-describedby')
    count.fill('5')
    page.locator('[data-form=subject] button').click()
    assert page.evaluate('S.subs.length') == 1
    page.locator('#nav [data-p=home]').click()
    page.screenshot(path='/tmp/madar-final-mobile.png')
    for width in (320, 430):
        page.set_viewport_size({'width': width, 'height': 800})
        check_pin('#nav [data-p=home]')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('#moreBtn').click()
    page.locator('#foot [data-p=settings]').click()
    page.locator('[data-act=lang]').click()
    assert page.locator('html').get_attribute('dir') == 'ltr'
    check_pin('#moreBtn')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.wait_for_timeout(300)
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1')
    assert float(page.locator('#navIndicator').evaluate('el => getComputedStyle(el).opacity')) == 0
    page.wait_for_function("navigator.serviceWorker.getRegistration().then(r => !!r && !!r.active)", timeout=15000)
    cached = page.evaluate('''async assets => {const c=await caches.open('studyos-v15');return Promise.all(assets.map(async x=>!!(await c.match(new URL(x,location.href).href))));}''', ASSETS)
    assert all(cached), cached
    assert not errors, errors
    context.close()

    reduced = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce')
    reduced.route('https://www.gstatic.com/**', lambda r: r.abort())
    reduced.add_init_script("localStorage.setItem('studyos_guest','1');localStorage.setItem('studyos_guide','1')")
    page = reduced.new_page()
    page.goto(BASE, wait_until='domcontentloaded')
    page.locator('#nav [data-p=review]').click()
    assert page.url.endswith('#review')
    assert page.locator('#navIndicator').evaluate("el=>getComputedStyle(el).transitionDuration") in ('0s', '0s, 0s')
    reduced.close()
    browser.close()
print('PASS: mobile indicator follows all sections, RTL/LTR and small screens; gear/dots; dark mode; input validation; reduced motion; desktop; offline assets')
