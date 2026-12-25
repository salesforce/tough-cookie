import { describe, expect, it } from 'vitest'
import { Cookie } from '../cookie/cookie.js'
import { CookieJar } from '../cookie/cookieJar.js'

const asciiCharacters = Array.from({ length: 128 }, (_, code) =>
  String.fromCharCode(code),
)

// RFC 6265 Section 4.1.1: path-value = <any CHAR except CTLs or ";">
const isPathCharacter = (character: string): boolean =>
  character >= ' ' && character <= '~' && character !== ';'

const validateWith = (attributes: {
  path?: string
  sameSite?: string | undefined
}): boolean =>
  new Cookie({ key: 'key', value: 'value', ...attributes }).validate()

describe('Cookie path validation (GH-698)', () => {
  it.each(asciiCharacters.filter(isPathCharacter))(
    'accepts the path character %j',
    (character) => {
      expect(validateWith({ path: `/a${character}b` })).toBe(true)
    },
  )

  it.each(asciiCharacters.filter((character) => !isPathCharacter(character)))(
    'rejects the path character %j in any position',
    (character) => {
      expect(validateWith({ path: `${character}/a` })).toBe(false)
      expect(validateWith({ path: `/a${character}b` })).toBe(false)
      expect(validateWith({ path: `/a${character}` })).toBe(false)
    },
  )

  it.each([
    '/app; Domain=example.com; SameSite=None',
    '/app\r\nSet-Cookie: other=value',
    '/\x80',
    '/\xff',
    '/café',
    '/日本',
    '/\ud800',
  ])('rejects the invalid path %j', (path) => {
    expect(validateWith({ path })).toBe(false)
  })

  it.each(['/caf%C3%A9', '/a%3Bb', '/a%0Ab', '/a%20b'])(
    'accepts the percent-encoded Path attribute %j',
    (path) => {
      const cookie = Cookie.parse(`key=value; Path=${path}`)
      expect(cookie?.path).toBe(path)
      expect(cookie?.validate()).toBe(true)
    },
  )
})

// With no Path attribute, the jar takes the path from the percent-decoded
// request URL, so the stored path can contain characters the grammar forbids.
// If the jar stops decoding, the encoded URLs below become valid.
describe('Validation of default paths from the request URL (GH-698)', () => {
  it.each([
    ['/app/x', '/app', true],
    ['/a%20b/x', '/a b', true],
    ['/a%3Bb/x', '/a%3Bb', true],
    ['/caf%C3%A9/x', '/café', false],
    ['/%E6%97%A5/x', '/日', false],
    ['/a;v=1/x', '/a;v=1', false],
    ['/a%0D%0Ab/x', '/a\r\nb', false],
    ['/a%00b/x', '/a\0b', false],
    ['/a%7Fb/x', '/a\x7fb', false],
  ])(
    'stores and sends a cookie from %j with path %j, validate() is %j',
    async (requestPath, path, valid) => {
      const url = `https://example.com${requestPath}`
      const jar = new CookieJar()
      const cookie = await jar.setCookie('key=value', url)
      expect(cookie?.path).toBe(path)
      expect(cookie?.validate()).toBe(valid)
      expect(await jar.getCookieString(url)).toBe('key=value')
    },
  )
})

describe('Cookie SameSite validation (GH-698)', () => {
  it.each([undefined, '', 'strict', 'lax', 'none', 'Strict', 'LAX', 'None'])(
    'accepts the SameSite value %j',
    (sameSite) => {
      expect(validateWith({ sameSite })).toBe(true)
    },
  )

  it.each([
    'None; Domain=example.com',
    'Lax\r\nSet-Cookie: other=value',
    'lax\n',
    ' lax',
    'laxative',
    'garbage',
  ])('rejects the invalid SameSite value %j', (sameSite) => {
    expect(validateWith({ sameSite })).toBe(false)
  })
})

describe('Permissive handling of invalid attributes', () => {
  it('does not affect parsing, storing or retrieving cookies', async () => {
    const header = 'key=value; Path=/café'
    expect(Cookie.parse(header)?.toString()).toBe(header)

    const jar = new CookieJar()
    const cookie = await jar.setCookie(header, 'https://example.com/café')
    expect(cookie?.path).toBe('/café')
    expect(await jar.getCookieString('https://example.com/café')).toBe(
      'key=value',
    )
  })
})
