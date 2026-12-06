import { describe, expect, it } from 'vitest'
import { type Callback, createPromiseCallback, safeToString } from '../utils.js'

describe('safeToString', () => {
  const recursiveArray: unknown[] = [1]
  recursiveArray.push([[recursiveArray], 2, [[recursiveArray]]], 3)

  const testCases = [
    ['undefined', undefined, 'undefined'],
    ['null', null, 'null'],
    ['boolean', true, 'true'],
    ['string', 'string', 'string'],
    ['number', 123, '123'],
    ['bigint', 321n, '321'],
    ['object', { object: 'yes' }, '[object Object]'],
    ['function', (a: number, b: number): number => a + b, '(a, b) => a + b'],
    ['symbol', Symbol('safeToString'), 'Symbol(safeToString)'],
    ['null object', Object.create(null), '[object Object]'],
    [
      'array with primitives',
      // eslint-disable-next-line no-sparse-arrays
      [1, 'hello', , undefined, , true, null],
      '1,hello,,,,true,',
    ],
    [
      'array with object/symbol',
      [Object.create(null), Symbol('safeToString')],
      '[object Object],Symbol(safeToString)',
    ],
    ['recursive array', recursiveArray, '1,,2,,3'],
  ]

  it.each(testCases)('works on %s', (_label, input, output) => {
    expect(safeToString(input)).toBe(output)
  })
})

describe('createPromiseCallback', () => {
  it('settles from a promise returned by the invoked function', async () => {
    const promiseCallback = createPromiseCallback<string>()
    promiseCallback.invoke(() => Promise.resolve('value'))
    await expect(promiseCallback.promise).resolves.toBe('value')
  })

  it('rejects from a rejected promise returned by the invoked function', async () => {
    const promiseCallback = createPromiseCallback<string>()
    promiseCallback.invoke(() => Promise.reject(new Error('failed')))
    await expect(promiseCallback.promise).rejects.toThrow('failed')
  })

  it('passes the callback as the last argument', async () => {
    const promiseCallback = createPromiseCallback<string>()
    promiseCallback.invoke((value: string, callback: Callback<string>) => {
      callback(null, value)
    }, 'value')
    await expect(promiseCallback.promise).resolves.toBe('value')
  })

  it('only invokes the callback for the first completion', () => {
    const results: unknown[] = []
    const promiseCallback = createPromiseCallback<string>((err, result) => {
      results.push(err ?? result)
    })
    promiseCallback.callback(null, 'first')
    promiseCallback.callback(null, 'second')
    expect(results).toEqual(['first'])
  })

  it('ignores the returned promise when the function declares the callback', async () => {
    const results: unknown[] = []
    const promiseCallback = createPromiseCallback<string>((err, result) => {
      results.push(err ?? result)
    })
    let complete: Callback<string> | undefined
    promiseCallback.invoke((callback: Callback<string>) => {
      complete = callback
      return Promise.resolve('early')
    })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(results).toEqual([])
    complete?.(null, 'callback')
    expect(results).toEqual(['callback'])
  })
})
