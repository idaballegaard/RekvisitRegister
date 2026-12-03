import assert from 'node:assert/strict'
import test from 'node:test'
import { danishDate } from './danish-date.ts'
import { InvalidLoanRequestError, validateLoanRequestInput } from './loan.service.ts'

test('Danish date changes at Copenhagen midnight in winter and summer', () => {
  for (const [instant, expected] of [
    ['2026-12-01T22:59:59Z', '2026-12-01'],
    ['2026-12-01T23:00:00Z', '2026-12-02'],
    ['2026-06-01T21:59:59Z', '2026-06-01'],
    ['2026-06-01T22:00:00Z', '2026-06-02'],
    ['2026-03-28T22:59:59Z', '2026-03-28'],
    ['2026-03-28T23:00:00Z', '2026-03-29'],
    ['2026-10-25T22:59:59Z', '2026-10-25'],
    ['2026-10-25T23:00:00Z', '2026-10-26'],
  ]) {
    assert.equal(danishDate(new Date(instant!)), expected)
  }
})

test('loan date validation uses the Danish date rather than UTC', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-01T22:59:59Z') })
  const period = { startDate: '2026-12-01', endDate: '2026-12-02' }
  assert.deepEqual(validateLoanRequestInput(period), period)
  t.mock.timers.setTime(new Date('2026-12-01T23:00:00Z').getTime())
  assert.throws(() => validateLoanRequestInput(period), InvalidLoanRequestError)
  assert.deepEqual(validateLoanRequestInput({ startDate: '2026-12-02', endDate: '2026-12-02' }), {
    startDate: '2026-12-02', endDate: '2026-12-02',
  })
})
