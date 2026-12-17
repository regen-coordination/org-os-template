import { describe, it, expect } from 'vitest'
import { testTimeoutMs } from './time-limit.ts'
import config from '../vitest.config.ts'

describe('the suite\'s time limit', () => {
  it('is 30 s when nothing is set', () => {
    expect(testTimeoutMs({})).toBe(30_000)
    expect(testTimeoutMs({ ADMIN_TEST_TIMEOUT_MS: '' })).toBe(30_000)
  })
  it('is what ADMIN_TEST_TIMEOUT_MS says, for a crowded machine', () => {
    expect(testTimeoutMs({ ADMIN_TEST_TIMEOUT_MS: '120000' })).toBe(120_000)
  })
  it('refuses a value that is not a time, in words', () => {
    for (const bad of ['2m', '0', '-5', '12.5', '30']) {
      expect(() => testTimeoutMs({ ADMIN_TEST_TIMEOUT_MS: bad })).toThrow(/ADMIN_TEST_TIMEOUT_MS is ".*whole number of milliseconds/)
    }
  })
  it('is the limit vitest runs with', () => {
    expect((config as { test: { testTimeout: number } }).test.testTimeout).toBe(testTimeoutMs())
  })
  it('is a hook\'s limit too: a hook that closes servers or cleans up ends by the same rule, not vitest\'s 10 s (0.4.1)', () => {
    // two hooks timed out at 10 s on a loaded runner (n2-acceptance's afterAll, agents-review's afterEach), their tests green
    expect((config as { test: { hookTimeout?: number } }).test.hookTimeout).toBe(testTimeoutMs())
  })
})
