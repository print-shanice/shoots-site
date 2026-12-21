import { expect, test, type Route } from '@playwright/test'
import { SHARE_PASSWORD, SHARE_TOKEN, expectPhotosLoaded, open, ready, recordTransitions, settled, transitions, unlock } from './helpers'

const chapters = (page: import('@playwright/test').Page) => page.locator('section.chapter').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))

test('front page shows public trips only, newest first', async ({ page }) => {
  await open(page, '/')
  expect(await chapters(page)).toEqual(['alps 2026', 'lisbon 2025'])
  const alps = page.getByRole('region', { name: 'alps 2026' })
  await expect(alps.getByText('zermatt · grindelwald')).toBeVisible()
  // the hidden photo is left out
  await expect(alps.locator('.strip > a')).toHaveCount(7)
  await expect(page.getByRole('button', { name: 'sign out' })).toHaveCount(0)
  await expectPhotosLoaded(page)
})

test('trip page shows every visible photo and no owner tools', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'alps 2026' }).first().click()
  await expect(page).toHaveURL('/trip/alps-2026')
  await expect(page.getByRole('heading', { name: 'alps 2026' })).toBeVisible()
  await expect(page.locator('.rows .tile')).toHaveCount(7)
  await expect(page.getByRole('button', { name: 'download all' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'copy link' })).toHaveCount(0)
  await expect(page.locator('.tick')).toHaveCount(0)
  await expectPhotosLoaded(page)

  await open(page, '/trip/lisbon-2025')
  await expect(page.getByRole('button', { name: 'download all' })).toHaveCount(0)
})

test('private and hidden things stay hidden', async ({ page, request }) => {
  for (const path of ['/trip/korea-2025', '/trip/notes-2024', '/trip/alps-2026/a08', '/trip/notes-2024/n01']) {
    await open(page, path)
    await expect(page.getByRole('heading', { name: 'nothing here' }), path).toBeVisible()
    await expect(page).not.toHaveTitle(/korea|notes/)
  }
  for (const path of ['/media/korea-2025/k01/640', '/media/notes-2024/n01/640', '/media/alps-2026/a08/640', '/download/lisbon-2025/l01']) {
    expect((await request.get(path)).status(), path).toBe(404)
  }
})

test('a share link asks for its password before showing anything', async ({ page, request }) => {
  await open(page, `/t/${SHARE_TOKEN}`)
  await expect(page.getByRole('heading', { name: 'korea 2025' })).toHaveCount(0)
  await expect(page.locator('.frame')).toHaveCount(0)
  await expect(page).toHaveTitle('shoots')
  expect(await page.locator('meta[property^="og:"]').count()).toBe(0)
  expect((await request.get(`/media/korea-2025/k01/640?k=${SHARE_TOKEN}`)).status()).toBe(404)
  expect((await request.get(`/download/korea-2025/k01?k=${SHARE_TOKEN}`)).status()).toBe(404)

  await page.getByLabel('password').fill('plum-otter-river-40')
  await page.getByRole('button', { name: 'open' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'wrong password' })).toBeVisible()

  // a photo address asks too, and phones may capitalise the first letter
  await open(page, `/t/${SHARE_TOKEN}/k01`)
  await page.getByLabel('password').fill(SHARE_PASSWORD.replace('p', 'P'))
  await page.getByRole('button', { name: 'open' }).click()
  await expect(page.getByRole('link', { name: 'download' })).toBeVisible()
  await expect(page).toHaveTitle('korea 2025 · shoots')
  expect((await page.request.get(`/media/korea-2025/k01/640?k=${SHARE_TOKEN}`)).status()).toBe(200)
})

test('share link shows that trip alone, with the photos picked for it', async ({ page, request }) => {
  await unlock(page)
  await expect(page.getByRole('heading', { name: 'korea 2025' })).toBeVisible()
  await expect(page.locator('.rows .tile')).toHaveCount(4)
  await expect(page.getByRole('button', { name: 'download all' })).toBeVisible()
  await expect(page.getByRole('link', { name: '← shoots' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'contact' })).toHaveCount(0)
  await expectPhotosLoaded(page)

  const src = await page.locator('.frame img').first().getAttribute('src')
  expect(src).toContain(`k=${SHARE_TOKEN}`)
  expect((await page.request.get(src!)).status()).toBe(200)
  expect((await page.request.get(src!.replace(/&k=[^&]+/, ''))).status()).toBe(404)
  expect((await request.get(src!)).status()).toBe(404)
  // not picked for the link
  expect((await page.request.get(`/media/korea-2025/k05/640?k=${SHARE_TOKEN}`)).status()).toBe(404)
  await open(page, `/t/${SHARE_TOKEN}/k05`)
  await expect(page.getByRole('heading', { name: 'nothing here' })).toBeVisible()

  await open(page, '/t/not-a-real-token')
  await expect(page.getByRole('heading', { name: 'nothing here' })).toBeVisible()
})

test('the shoots heading on a share link leads to the front page', async ({ page }) => {
  await unlock(page)
  await page.getByRole('link', { name: 'shoots', exact: true }).click()
  await expect(page).toHaveURL('/')
  await ready(page)
  expect(await chapters(page)).toEqual(['alps 2026', 'lisbon 2025'])
})

test('photo page steps through a trip with the keyboard', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL('/trip/alps-2026/a01')
  await expect(page.getByText('1 of 7')).toBeVisible()
  await expect(page.locator('.hero img.hi')).toHaveJSProperty('complete', true)

  await settled(page)
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL('/trip/alps-2026/a02')
  await expect(page.getByText('2 of 7')).toBeVisible()
  await settled(page)
  await page.keyboard.press('ArrowLeft')
  await expect(page).toHaveURL('/trip/alps-2026/a01')
  await settled(page)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/trip/alps-2026')
})

test('previous and next slide whole photos across', async ({ page }) => {
  await open(page, '/trip/alps-2026/a02')
  await settled(page)
  await recordTransitions(page)
  for (const [key, url] of [['ArrowRight', '/trip/alps-2026/a03'], ['ArrowLeft', '/trip/alps-2026/a02']]) {
    await page.keyboard.press(key)
    const [vt] = await transitions(page)
    await expect(page).toHaveURL(url)
    for (const pseudo of ['::view-transition-old(glide-out)', '::view-transition-new(glide-in)']) {
      expect(vt.anims.find((a) => a.pseudo === pseudo), pseudo).toMatchObject({ duration: 400, props: ['translate'] })
    }
    // the number in "3 of 7" rolls
    for (const pseudo of ['::view-transition-old(count-out)', '::view-transition-new(count-in)']) {
      expect(vt.anims.find((a) => a.pseudo === pseudo)?.props, pseudo).toEqual(expect.arrayContaining(['translate', 'opacity']))
    }
  }
  await settled(page)
  await expect(page.locator('[style*="view-transition-name"]')).toHaveCount(0)
})

test('opening a photo glides it out of the strip', async ({ page }) => {
  await open(page, '/')
  await recordTransitions(page)
  await page.getByRole('link', { name: 'lisbon 2025, photo 1 of 6' }).click()
  const [vt] = await transitions(page)
  await expect(page).toHaveURL('/trip/lisbon-2025/l01?from=home')
  expect(vt.anims.find((a) => a.pseudo === '::view-transition-group(p-lisbon-2025-l01)')).toMatchObject({ duration: 750 })
  expect(vt.anims.find((a) => a.pseudo === '::view-transition-old(root)')).toMatchObject({ duration: 380 })
  // the photo page's text fades in as the photo lands
  for (const on of ['topnav', 'viewer-foot']) {
    expect(vt.anims.find((a) => a.on === on), on).toMatchObject({ duration: 300, delay: 400, props: ['opacity'] })
  }
})

test('see trip and back to shoots fade, without flying the photos', async ({ page }) => {
  await open(page, '/')
  await recordTransitions(page)
  await page.getByRole('region', { name: 'alps 2026' }).getByRole('link', { name: 'see trip' }).click()
  await expect(page).toHaveURL('/trip/alps-2026')
  await ready(page)
  await page.getByRole('link', { name: '← shoots' }).click()
  await expect(page).toHaveURL('/')
  await ready(page)
  for (const vt of await transitions(page, 0)) {
    expect(vt.anims.filter((a) => a.pseudo?.startsWith('::view-transition-group(p-'))).toEqual([])
  }
})

test('arrows pressed during a slide are not lost', async ({ page }) => {
  await open(page, '/trip/alps-2026/a02')
  await settled(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL('/trip/alps-2026/a04')
  await expect(page.getByText('4 of 7')).toBeVisible()
})

test('a photo opened from the front page goes back there', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'lisbon 2025, photo 1 of 6' }).click()
  await expect(page).toHaveURL('/trip/lisbon-2025/l01?from=home')
  await expect(page.getByRole('link', { name: '← shoots' })).toBeVisible()
  await settled(page)
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/')
})

test('going back glides the photo into its place in the strip', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await open(page, '/')
  const strip = page.getByRole('region', { name: 'lisbon 2025' }).locator('[data-strip]')
  const link = page.getByRole('link', { name: 'lisbon 2025, photo 4 of 6' })
  await link.scrollIntoViewIfNeeded()
  // let scroll-snap settle
  await strip.evaluate((s) => new Promise<void>((done) => {
    let last = -1
    const check = () => (s.scrollLeft === last ? done() : ((last = s.scrollLeft), setTimeout(check, 150)))
    check()
  }))
  const left = await strip.evaluate((s) => s.scrollLeft)
  expect(left).toBeGreaterThan(0)
  await link.click()
  await expect(page).toHaveURL('/trip/lisbon-2025/l04?from=home')
  await settled(page)

  await recordTransitions(page)
  await page.keyboard.press('Escape')
  const [vt] = await transitions(page)
  await expect(page).toHaveURL('/')
  expect(vt.anims.find((a) => a.pseudo === '::view-transition-group(glide-photo)')).toMatchObject({ duration: 750 })
  // the strip's other photos drift in
  expect(vt.anims.filter((a) => a.on.split(' ').includes('frame') && a.props.includes('translate')).length).toBeGreaterThan(0)
  // scroll is restored before the strip is captured, so the photo lands in the right place
  expect(await strip.evaluate((s) => s.scrollLeft)).toBe(left)
  await settled(page)
  await expect(page.locator('[style*="view-transition-name"]')).toHaveCount(0)
  await expect(page.locator('[data-drift]')).toHaveCount(0)
})

test('the strip follows the photos stepped through, so back lands where you are', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 })
  await open(page, '/')
  const strip = page.getByRole('region', { name: 'alps 2026' }).locator('[data-strip]')
  expect(await strip.evaluate((s) => s.scrollLeft)).toBe(0)
  await page.getByRole('link', { name: 'alps 2026, photo 1 of 7' }).click()
  await expect(page).toHaveURL('/trip/alps-2026/a01?from=home')
  await expect(page.locator('.hero img.hi')).toHaveJSProperty('complete', true)
  await settled(page)
  for (let i = 2; i <= 6; i++) {
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(`/trip/alps-2026/a0${i}?from=home`)
    await settled(page)
  }
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/')
  await settled(page)
  const box = await strip.evaluate((s) => {
    const f = s.querySelector<HTMLElement>('.frame[data-vt$="a06"]')!.getBoundingClientRect()
    const r = s.getBoundingClientRect()
    return { left: f.left - r.left, right: r.right - f.right }
  })
  expect(box.left).toBeGreaterThanOrEqual(-1)
  expect(box.right).toBeGreaterThanOrEqual(-1)
})

test('a trip page scrolls to the photo stepped to', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 })
  await open(page, '/trip/alps-2026')
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL('/trip/alps-2026/a01')
  await expect(page.locator('.hero img.hi')).toHaveJSProperty('complete', true)
  await settled(page)
  for (let i = 2; i <= 7; i++) {
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(`/trip/alps-2026/a0${i}`)
    await settled(page)
  }
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/trip/alps-2026')
  await settled(page)
  const box = await page.locator('.frame[data-vt$="a07"]').evaluate((f) => {
    const r = f.getBoundingClientRect()
    return { top: r.top, bottom: r.bottom, vh: window.innerHeight }
  })
  expect(box.top).toBeGreaterThanOrEqual(0)
  expect(box.bottom).toBeLessThanOrEqual(box.vh)
})

test('an arrow pressed while a shared photo opens lets it land first', async ({ page }) => {
  await unlock(page)
  await recordTransitions(page)
  await page.locator('.rows .tile a').first().click()
  await page.locator('.viewer').waitFor({ state: 'attached' })
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/k02`)
  await expect(page.getByText('2 of 4')).toBeVisible()
  const [opening, slide] = await transitions(page, 2)
  expect(opening.anims.some((a) => a.pseudo === '::view-transition-group(p-korea-2025-k01)')).toBe(true)
  expect(opening.cut).toBe(false)
  expect(slide.anims.some((a) => a.pseudo === '::view-transition-new(glide-in)')).toBe(true)
})

test('steps on a slow connection slide at once, with the copy the trip page showed', async ({ page }) => {
  await unlock(page)
  await expectPhotosLoaded(page)
  // private photos and pages come from the server every time; the rows have already loaded the 640 px copies
  const slow = async (route: Route) => {
    await new Promise((r) => setTimeout(r, 1500))
    await route.continue().catch(() => undefined)
  }
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/k01`)
  await page.route('**/media/**/1280?*', slow)
  await page.route((url) => url.searchParams.has('_rsc'), slow)
  await settled(page)
  await recordTransitions(page)
  for (const id of ['k02', 'k03', 'k04']) {
    await page.keyboard.press('ArrowRight')
    await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/${id}`, { timeout: 1000 })
    const [slide] = await transitions(page)
    expect(slide.held, `${id} held the page`).toBeLessThan(250)
    expect(slide.anims.some((a) => a.pseudo === '::view-transition-new(glide-in)')).toBe(true)
    await expect.poll(() => page.locator('.hero img').evaluateAll((imgs) => imgs.some((i) => (i as HTMLImageElement).naturalWidth > 0))).toBe(true)
  }
  // the full photo follows
  await expect(page.locator('.hero img.hi')).toHaveAttribute('data-loaded', '')
})

test('a photo stepped to survives reload, back and forward', async ({ page }) => {
  await unlock(page)
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/k01`)
  await settled(page)
  await page.keyboard.press('ArrowRight')
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/k02`)
  await settled(page)
  await page.goBack()
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}`)
  await expect(page.locator('.rows')).toBeVisible()
  await page.goForward()
  await expect(page).toHaveURL(`/t/${SHARE_TOKEN}/k02`)
  await expect(page.getByText('2 of 4')).toBeVisible()
  await page.reload()
  await expect(page.getByText('2 of 4')).toBeVisible()
})

test('esc pressed during a slide still goes back', async ({ page }) => {
  await open(page, '/trip/alps-2026')
  await page.locator('.rows .tile a').first().click()
  await expect(page).toHaveURL('/trip/alps-2026/a01')
  await settled(page)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL('/trip/alps-2026')
  await expect(page.locator('.rows')).toBeVisible()
})

test('downloads only where allowed', async ({ page, request }) => {
  const res = await request.get('/download/alps-2026/a01')
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('image/jpeg')
  expect(res.headers()['content-disposition']).toBe('attachment; filename="alps-2026-a01.jpg"')

  await open(page, '/trip/alps-2026/a01')
  await expect(page.getByRole('link', { name: 'download' })).toHaveAttribute('href', /^\/download\/alps-2026\/a01\?v=/)
  await open(page, '/trip/lisbon-2025/l01')
  await expect(page.getByRole('link', { name: 'download' })).toHaveCount(0)

  // a share link has its own setting
  await unlock(page)
  expect((await page.request.get(`/download/korea-2025/k01?k=${SHARE_TOKEN}`)).status()).toBe(200)
  expect((await page.request.get(`/download/korea-2025/k05?k=${SHARE_TOKEN}`)).status()).toBe(404)
  await open(page, `/t/${SHARE_TOKEN}/k01`)
  await expect(page.getByRole('link', { name: 'download' })).toHaveAttribute('href', new RegExp(`k=${SHARE_TOKEN}`))
})

test('the front page and a photo page carry a photo for link previews', async ({ page, request }) => {
  const preview = async (path: string) => {
    await open(page, path)
    const url = new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!)
    return url.pathname + url.search
  }
  const home = await preview('/')
  expect(home).toMatch(/^\/media\/alps-2026\/a01\/og\?v=/)
  // fetched without cookies, as a chat app would
  const res = await request.get(home)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toBe('image/jpeg')
  expect(await preview('/trip/alps-2026/a02')).toMatch(/^\/media\/alps-2026\/a02\/og\?v=/)
  await expect(page.locator('meta[property="og:image:height"]')).toHaveAttribute('content', '900')
  await open(page, '/trip/alps-2026/a01')
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', 'gornergrat')
  // a hidden photo gives nothing away
  await open(page, '/trip/alps-2026/a08')
  await expect(page.locator('meta[property="og:image"]')).toHaveCount(0)
})

test('scripts that arrive after the page has shown never bring the loader back', async ({ page }) => {
  test.slow()
  // the CSS fallback takes the loader down at 10 s; the scripts come after that
  await page.route('**/_next/static/**/*.js', async (route) => {
    await new Promise((r) => setTimeout(r, 12_000))
    await route.continue().catch(() => undefined)
  })
  await page.addInitScript(() => {
    const w = window as Window & { __seen?: Set<string> }
    w.__seen = new Set()
    const look = () => {
      const loader = document.querySelector('.curtain')
      const head = document.querySelector('.chapter-head')
      if (loader && head && performance.now() > 11_000) {
        const s = getComputedStyle(loader)
        if (s.visibility === 'visible' && Number(s.opacity) > 0.05) w.__seen!.add('loader')
        if (Number(getComputedStyle(head).opacity) < 0.95) w.__seen!.add('blank')
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto('/')
  await page.waitForFunction(() => document.documentElement.classList.contains('hydrated'), null, { timeout: 30_000 })
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => [...(window as Window & { __seen?: Set<string> }).__seen!])).toEqual([])
  // and the page works as usual from here
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.getByRole('link', { name: 'alps 2026' }).first().click()
  await expect(page).toHaveURL('/trip/alps-2026')
})

test('contact page', async ({ page }) => {
  await open(page, '/')
  await page.getByRole('link', { name: 'contact' }).click()
  await expect(page.getByRole('heading', { name: 'write to me' })).toBeVisible()
  await expect(page.locator('a[href^="mailto:"]')).toHaveCount(1)
})

test('security headers are sent', async ({ request }) => {
  const h = (await request.get('/')).headers()
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'")
  expect(h['referrer-policy']).toBe('same-origin')
  expect(h['x-powered-by']).toBeUndefined()
})
