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

/** A callback-style store whose methods return a promise that resolves before the callback. */
function earlyResolvingCallbackStore(): Store {
  const inner = new MemoryCookieStore()
  const store = new Store()
  store.synchronous = false
  const later = (fn: () => void): void => {
    setTimeout(fn, 1)
  }
  Object.assign(store, {
    findCookie: (
      domain: Nullable<string>,
      path: Nullable<string>,
      key: Nullable<string>,
      callback: Callback<Cookie | undefined>,
    ) => {
      later(() => {
        inner.findCookie(domain, path, key, callback)
      })
      return Promise.resolve()
    },
    findCookies: (
      domain: Nullable<string>,
      path: Nullable<string>,
      allowSpecialUseDomain: boolean,
      callback: Callback<Cookie[]>,
    ) => {
      later(() => {
        inner.findCookies(
          domain as string,
          path as string,
          allowSpecialUseDomain,
          callback,
        )
      })
      return Promise.resolve()
    },
    putCookie: (cookie: Cookie, callback: ErrorCallback) => {
      later(() => {
        inner.putCookie(cookie, callback)
      })
      return Promise.resolve()
    },
    updateCookie: (
      oldCookie: Cookie,
      newCookie: Cookie,
      callback: ErrorCallback,
    ) => {
      later(() => {
        inner.updateCookie(oldCookie, newCookie, callback)
      })
      return Promise.resolve()
    },
  })
  return store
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

describe('CookieJar with callback stores that return early promises', () => {
  it('waits for the callback', async () => {
    const jar = new CookieJar(earlyResolvingCallbackStore())

    await withDeadline(jar.setCookie('a=b', url))
    const cookies = await withDeadline(jar.getCookies(url))

    expect(cookies.map((cookie) => cookie.cookieString())).toEqual(['a=b'])
  })
})
