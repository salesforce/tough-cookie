import { describe, expect, it } from 'vitest'
import { Cookie, CookieJar } from '../cookie/index.js'

describe('SameSite casing in CookieJar', () => {
  const url = 'https://example.test/'

  it('applies Strict to a cookie restored from JSON', async () => {
    const jar = new CookieJar()
    const cookie = Cookie.fromJSON({ key: 'k', value: 'v', sameSite: 'Strict' })
    if (!cookie) throw new Error('Expected a cookie')
    await jar.setCookie(cookie, url)

    expect(await jar.getCookieString(url, { sameSiteContext: 'lax' })).toBe('')
    expect(await jar.getCookieString(url, { sameSiteContext: 'strict' })).toBe(
      'k=v',
    )
    expect(cookie.sameSite).toBe('Strict')
  })

  it('applies Lax to a constructed cookie', async () => {
    const jar = new CookieJar()
    const cookie = new Cookie({ key: 'k', value: 'v', sameSite: 'LAX' })
    await jar.setCookie(cookie, url)

    expect(await jar.getCookieString(url, { sameSiteContext: 'none' })).toBe('')
    expect(await jar.getCookieString(url, { sameSiteContext: 'lax' })).toBe(
      'k=v',
    )
  })

  it('accepts mixed-case None in a cross-site context', async () => {
    const jar = new CookieJar()
    const cookie = new Cookie({ key: 'k', value: 'v', sameSite: 'NoNe' })
    await jar.setCookie(cookie, url, { sameSiteContext: 'none' })

    expect(await jar.getCookieString(url, { sameSiteContext: 'none' })).toBe(
      'k=v',
    )
  })
})
