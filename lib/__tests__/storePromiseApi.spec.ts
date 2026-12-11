/* eslint-disable @typescript-eslint/no-unused-vars */
import { describe, expect, it } from 'vitest'
import { Cookie } from '../cookie/cookie.js'
import { CookieJar } from '../cookie/cookieJar.js'
import { MemoryCookieStore } from '../memstore.js'
import { Store } from '../store.js'
import type { Callback, ErrorCallback, Nullable } from '../utils.js'

class PromiseOnlyStore extends Store {
  private readonly inner = new MemoryCookieStore()

  constructor() {
    super()
    this.synchronous = false
  }

  override findCookie(
    domain: Nullable<string>,
    path: Nullable<string>,
    key: Nullable<string>,
  ): Promise<Cookie | undefined> {
    return this.inner.findCookie(domain, path, key)
  }

  override findCookies(
    domain: Nullable<string>,
    path: Nullable<string>,
    allowSpecialUseDomain?: boolean,
  ): Promise<Cookie[]> {
    return this.inner.findCookies(
      domain as string,
      path as string,
      allowSpecialUseDomain,
    )
  }

  override putCookie(cookie: Cookie): Promise<void> {
    return this.inner.putCookie(cookie)
  }

  override updateCookie(oldCookie: Cookie, newCookie: Cookie): Promise<void> {
    return this.inner.updateCookie(oldCookie, newCookie)
  }

  override removeCookie(
    domain: Nullable<string>,
    path: Nullable<string>,
    key: Nullable<string>,
  ): Promise<void> {
    return this.inner.removeCookie(domain ?? '', path ?? '', key ?? '')
  }

  override removeCookies(
    domain: string,
    path: Nullable<string>,
  ): Promise<void> {
    return this.inner.removeCookies(domain, path ?? '')
  }

  override removeAllCookies(): Promise<void> {
    return this.inner.removeAllCookies()
  }

  override getAllCookies(): Promise<Cookie[]> {
    return this.inner.getAllCookies()
  }
}

/** Promise-only store whose methods still declare (and ignore) a trailing callback parameter. */
class PromiseStoreWithCallbackParams extends Store {
  private readonly inner = new MemoryCookieStore()

  constructor() {
    super()
    this.synchronous = false
  }

  override findCookie(
    domain: Nullable<string>,
    path: Nullable<string>,
    key: Nullable<string>,
    _callback?: Callback<Cookie | undefined>,
  ): Promise<Cookie | undefined> {
    return this.inner.findCookie(domain, path, key)
  }

  override findCookies(
    domain: Nullable<string>,
    path: Nullable<string>,
    allowSpecialUseDomain = false,
    _callback?: Callback<Cookie[]>,
  ): Promise<Cookie[]> {
    return this.inner.findCookies(
      domain as string,
      path as string,
      allowSpecialUseDomain,
    )
  }

  override putCookie(cookie: Cookie, _callback?: ErrorCallback): Promise<void> {
    return this.inner.putCookie(cookie)
  }

  override updateCookie(
    oldCookie: Cookie,
    newCookie: Cookie,
    _callback?: ErrorCallback,
  ): Promise<void> {
    return this.inner.updateCookie(oldCookie, newCookie)
  }
}

/** Makes a synchronous store throw from putCookie and updateCookie. */
function failWrites(store: MemoryCookieStore): void {
  store.putCookie = (): Promise<void> => {
    throw new Error('write failed')
  }
  store.updateCookie = (): Promise<void> => {
    throw new Error('write failed')
  }
}

async function withDeadline<T>(promise: Promise<T>): Promise<T> {
  return await new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('store operation did not settle'))
    }, 250)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

const url = 'http://example.com/'
const serializedJar = {
  cookies: [
    new Cookie({
      key: 'a',
      value: 'b',
      domain: 'example.com',
      path: '/',
    }).toJSON(),
  ],
}

describe('CookieJar with promise-only stores', () => {
  it('settles setCookie and getCookies', async () => {
    const jar = new CookieJar(new PromiseOnlyStore())

    await withDeadline(jar.setCookie('a=b', url))
    await withDeadline(jar.setCookie('a=c', url))
    const cookies = await withDeadline(jar.getCookies(url))

    expect(cookies.map((cookie) => cookie.cookieString())).toEqual(['a=c'])
  })

  it('settles serialize', async () => {
    const jar = new CookieJar(new PromiseOnlyStore())
    await withDeadline(jar.setCookie('a=b', url))

    const serialized = await withDeadline(jar.serialize())

    expect(serialized.cookies).toHaveLength(1)
  })

  it('settles deserialize', async () => {
    const jar = await withDeadline(
      CookieJar.deserialize(serializedJar, new PromiseOnlyStore()),
    )

    expect(await withDeadline(jar.getCookies(url))).toHaveLength(1)
  })

  it('settles removeAllCookies', async () => {
    const jar = new CookieJar(new PromiseOnlyStore())
    await withDeadline(jar.setCookie('a=b', url))

    await withDeadline(jar.removeAllCookies())

    expect(await withDeadline(jar.getCookies(url))).toHaveLength(0)
  })

  it('settles removeAllCookies through getAllCookies and removeCookie', async () => {
    const store = new PromiseOnlyStore()
    // Use the fallback that removes cookies one by one.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    store.removeAllCookies = Store.prototype.removeAllCookies
    const jar = new CookieJar(store)
    await withDeadline(jar.setCookie('a=b', url))
    await withDeadline(jar.setCookie('c=d', url))

    await withDeadline(jar.removeAllCookies())

    expect(await withDeadline(jar.getCookies(url))).toHaveLength(0)
  })

  it('rejects when a store promise rejects', async () => {
    const store = new PromiseOnlyStore()
    store.putCookie = (): Promise<void> =>
      Promise.reject(new Error('put failed'))
    const jar = new CookieJar(store)

    await expect(withDeadline(jar.setCookie('a=b', url))).rejects.toThrow(
      'put failed',
    )
  })
})

describe('CookieJar with promise stores that declare a callback parameter', () => {
  it('settles setCookie and getCookies', async () => {
    const jar = new CookieJar(new PromiseStoreWithCallbackParams())

    await withDeadline(jar.setCookie('a=b', url))
    await withDeadline(jar.setCookie('a=c', url))
    const cookies = await withDeadline(jar.getCookies(url))

    expect(cookies.map((cookie) => cookie.cookieString())).toEqual(['a=c'])
  })
})

describe('CookieJar with a store that throws while writing', () => {
  it('rejects setCookie when putCookie or updateCookie throws', async () => {
    const store = new MemoryCookieStore()
    const jar = new CookieJar(store)
    await withDeadline(jar.setCookie('a=b', url))
    failWrites(store)

    // updateCookie path (the cookie already exists)
    await expect(withDeadline(jar.setCookie('a=c', url))).rejects.toThrow(
      'write failed',
    )
    // putCookie path (new cookie)
    await expect(withDeadline(jar.setCookie('x=y', url))).rejects.toThrow(
      'write failed',
    )
  })

  it('throws from setCookieSync when putCookie or updateCookie throws', () => {
    const store = new MemoryCookieStore()
    const jar = new CookieJar(store)
    jar.setCookieSync('a=b', url)
    failWrites(store)

    expect(() => jar.setCookieSync('a=c', url)).toThrow('write failed')
    expect(() => jar.setCookieSync('x=y', url)).toThrow('write failed')
  })
})
