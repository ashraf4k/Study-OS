#!/usr/bin/env python3
"""Exercise room boot with the real public Firebase SDK and with the SDK blocked.

Run a local HTTP server at 127.0.0.1:4182 from the project root first.
Does not sign in or write data to Firebase.
"""
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4182/#rooms'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True,
                                args=['--no-sandbox', '--ignore-certificate-errors'])
    context = browser.new_context(viewport={'width': 1280, 'height': 900},
                                  ignore_https_errors=True, service_workers='block')
    context.add_init_script("localStorage.setItem('studyos_guest','1');localStorage.setItem('studyos_guide','1')")
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(BASE, wait_until='domcontentloaded', timeout=30000)
    page.get_by_text('يلزم تسجيل الدخول لاستخدام الغرف.').wait_for(timeout=30000)
    assert not errors, errors
    print('PASS: actual Firebase SDK loads; a guest sees the rooms sign-in prompt')
    context.close()

    blocked = browser.new_context(viewport={'width': 1280, 'height': 900},
                                   service_workers='block')
    blocked.add_init_script("localStorage.setItem('studyos_guest','1');localStorage.setItem('studyos_guide','1')")
    blocked.route('https://www.gstatic.com/firebasejs/**', lambda route: route.abort())
    page = blocked.new_page()
    page.goto(BASE, wait_until='domcontentloaded', timeout=30000)
    page.get_by_text('تعذّر تحميل الغرف. تحقّق من اتصال الإنترنت ثم حاول مجدداً.').wait_for(timeout=30000)
    assert page.locator('[data-act=retryRooms]').count() == 1
    print('PASS: unavailable Firebase SDK shows an error and retry control instead of an endless loading screen')
    browser.close()
