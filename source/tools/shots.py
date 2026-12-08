"""Screenshot every screen (phone + laptop, light + dark) and click through the main flows."""
import sys, os, http.server, threading, functools
from playwright.sync_api import sync_playwright

ROOT = sys.argv[1]
OUT = sys.argv[2]
os.makedirs(OUT, exist_ok=True)
handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=ROOT)
handler.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    def page_for(w, h, dark=False):
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2, color_scheme='dark' if dark else 'light')
        pg = ctx.new_page()
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        pg.route('**/fonts.googleapis.com/**', lambda r: r.abort())
        pg.goto('http://127.0.0.1:8765/index.html')
        pg.wait_for_selector('.main', timeout=8000)
        pg.wait_for_timeout(300)
        return pg

    def tab(pg, name):
        pg.click(f'.tabbar [data-tab="{name}"], .side-nav [data-tab="{name}"] >> visible=true')
        pg.wait_for_timeout(250)

    # Phone, light: every tab
    pg = page_for(390, 844)
    for t in ['start', 'history', 'goals', 'rates', 'more']:
        tab(pg, t)
        pg.screenshot(path=f'{OUT}/phone_{t}.png', full_page=True)
    # Flows: add an expense in EUR
    tab(pg, 'start')
    pg.click('.mobile-only[data-act="add"]')
    pg.fill('#e-amt', '20,50')
    pg.click('.sheet [data-v="EUR"]')
    pg.click('.sheet [data-v="Rozrywka"]')
    pg.fill('#e-note', 'Muzeum')
    pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/phone_add.png')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.entries.some(e => e.note === 'Muzeum' && e.currency === 'EUR' && e.pln > 80)"), 'EUR expense not saved'
    # Tick off rent with a different amount
    pg.click('.row:has-text("Czynsz") .check')
    pg.fill('#p-amt', '2 450')
    pg.screenshot(path=f'{OUT}/phone_pay.png')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.payments.some(p => p.fixedId === 'f1' && p.amount === 2450)"), 'payment not saved'
    # Savings transfer adds to the goal
    pg.click('.row:has-text("Cel: Wakacje") .check')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.goals.find(g => g.id === 'g1').saved === 5000"), 'goal not increased'
    pg.screenshot(path=f'{OUT}/phone_start_after.png', full_page=True)
    # Yearly set-aside: Nov not ticked -> Dec shows 200 + 200 rolled over; tick 300 -> 100 stays owed
    assert pg.is_visible('.row:has-text("Odłóż: Ubezpieczenie auta") >> text=400,00'), 'rollover amount missing'
    pg.screenshot(path=f'{OUT}/phone_yearly_line.png', full_page=True)
    pg.click('.row:has-text("Odłóż: Ubezpieczenie auta") .check')
    pg.fill('#p-amt', '300')
    pg.screenshot(path=f'{OUT}/phone_yearly_sheet.png')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.yearlyPays.some(p => p.yearlyId === 'y1' && p.amount === 300 && p.month === '2026-12')"), 'yearly set-aside not saved'
    pg.click('[data-act="month"][data-step="1"] >> visible=true'); pg.wait_for_timeout(300)
    assert pg.is_visible('.row:has-text("Odłóż: Ubezpieczenie auta") >> text=300,00'), 'January should show 200 + 100 rolled'
    pg.screenshot(path=f'{OUT}/phone_january.png', full_page=True)
    pg.click('[data-act="month"][data-step="-1"] >> visible=true'); pg.wait_for_timeout(300)
    # Exchange with comparison hint
    pg.click('.mobile-only[data-act="add"]')
    pg.click('.sheet [data-mode="exchange"]')
    pg.fill('#x-amt', '1000')
    pg.fill('#x-pln', '565,00')
    pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/phone_exchange.png')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.entries.some(e => e.kind === 'exchange' && e.amount === 1000 && e.nbpRate > 0)"), 'exchange not saved'
    # Invalid amount shows an error and saves nothing
    pg.click('.mobile-only[data-act="add"]')
    pg.fill('#e-amt', 'abc')
    pg.click('.sheet-actions .btn')
    pg.wait_for_timeout(200)
    assert pg.is_visible('.sheet .error'), 'no validation error'
    pg.keyboard.press('Escape')
    # Installments: listed under Cele, add a new one ending in February 2027
    tab(pg, 'goals')
    assert pg.is_visible('text=Zakupy na raty'), 'installments section missing'
    pg.click('[data-act="edit-inst"].btn')
    pg.fill('#i-name', 'Rower'); pg.fill('#i-amt', '200')
    pg.select_option('#i-end', '2027-02')
    pg.screenshot(path=f'{OUT}/phone_inst_sheet.png')
    pg.click('.sheet-actions .btn:last-child'); pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.fixed.some(f => f.name === 'Rower' && f.kind === 'installment' && f.endMonth === '2027-02')"), 'installment not saved'
    pg.screenshot(path=f'{OUT}/phone_goals_inst.png', full_page=True)
    tab(pg, 'start')
    assert pg.is_visible('.row:has-text("Telefon") >> text=rata 3 z 4'), 'installment number missing'
    for _ in range(3): pg.click('[data-act="month"][data-step="1"] >> visible=true'); pg.wait_for_timeout(250)
    assert not pg.is_visible('.row:has-text("Telefon")'), 'installment should be gone in March 2027'
    assert not pg.is_visible('.row:has-text("Rower")'), 'Rower should be gone in March 2027'
    for _ in range(3): pg.click('[data-act="month"][data-step="-1"] >> visible=true'); pg.wait_for_timeout(250)
    # Expense every 2 months: add one starting this month, it shows now, skips next month, returns after
    tab(pg, 'goals')
    assert pg.is_visible('text=Wydatki cykliczne'), 'cyclic section missing'
    pg.click('[data-act="edit-cyc"].btn')
    pg.fill('#c-name', 'Serwis kotła'); pg.fill('#c-amt', '250')
    pg.click('.sheet [data-name="intervalMonths"][data-v="2"]')
    pg.screenshot(path=f'{OUT}/phone_cyc_sheet.png')
    pg.click('.sheet-actions .btn:last-child'); pg.wait_for_timeout(300)
    assert pg.evaluate("window.__db.fixed.some(f => f.name === 'Serwis kotła' && f.intervalMonths === 2 && f.kind === 'cyclic')"), 'cyclic not saved'
    pg.screenshot(path=f'{OUT}/phone_goals_cyc.png', full_page=True)
    tab(pg, 'start')
    assert pg.is_visible('.row:has-text("Serwis kotła") >> text=co 2 miesiące'), 'cyclic not on December list'
    assert not pg.is_visible('.row:has-text("Woda")'), 'water (every 3 from Nov) should skip December'
    pg.click('[data-act="month"][data-step="1"] >> visible=true'); pg.wait_for_timeout(250)
    assert not pg.is_visible('.row:has-text("Serwis kotła")'), 'every-2 should skip January'
    pg.click('[data-act="month"][data-step="1"] >> visible=true'); pg.wait_for_timeout(250)
    assert pg.is_visible('.row:has-text("Serwis kotła")') and pg.is_visible('.row:has-text("Woda")'), 'both due in February'
    for _ in range(2): pg.click('[data-act="month"][data-step="-1"] >> visible=true'); pg.wait_for_timeout(250)
    # Limits sheet and fixed list
    tab(pg, 'more')
    pg.click('[data-act="limits"]'); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/phone_limits.png')
    pg.keyboard.press('Escape')
    pg.click('[data-act="fixed-list"]'); pg.wait_for_timeout(200)
    pg.screenshot(path=f'{OUT}/phone_fixed.png')
    pg.keyboard.press('Escape')
    # Month switch to November and back
    tab(pg, 'start')
    pg.click('[data-act="month"][data-step="-1"] >> visible=true'); pg.wait_for_timeout(300)
    pg.screenshot(path=f'{OUT}/phone_november.png', full_page=True)

    # Phone, dark
    pg = page_for(390, 844, dark=True)
    pg.screenshot(path=f'{OUT}/phone_dark_start.png', full_page=True)
    tab(pg, 'rates')
    pg.screenshot(path=f'{OUT}/phone_dark_rates.png', full_page=True)

    # Laptop, light and dark
    for dark in (False, True):
        pg = page_for(1366, 860, dark=dark)
        suffix = 'dark' if dark else 'light'
        pg.screenshot(path=f'{OUT}/laptop_{suffix}_start.png', full_page=True)
        if not dark:
            for t in ['history', 'goals', 'rates', 'more']:
                tab(pg, t)
                pg.screenshot(path=f'{OUT}/laptop_{t}.png', full_page=True)
    b.close()

print('errors:', errors or 'none')
print('flows ok')
