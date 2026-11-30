/**
 * @author Shakib
 * @since 30/11/26
 */
import { expect, test } from 'claude-code/testing'
import type { EngineInterface } from 'claude-code'

import { AGY_OFF, DEFAULT_POOL, ENGINES, OPT_IN_ENGINES, poolOf, resolveHeadEngine } from './lib/engines'
import { AGY_TERMS_WARNING, AUTO_CONSENT_QUESTION, CONSENT_QUESTION, CONSENT_YES, OPT_IN_CONSENT_YES } from './lib/policy'
import { consentKey, hasConsent, hasConsentAll, withoutUnconsentedOptIns } from './lib/runtime'

const fakeStore = (values: Record<string, unknown>, answer?: string) => {
  const asked: { question: string; options: readonly string[] }[] = []
  const $ = {
    store: {
      get: async (key: string) => values[key],
      set: async (key: string, value: unknown) => { values[key] = value },
    },
    ui: {
      ask: async (question: string, opts: { options: readonly string[] }) => {
        asked.push({ question, options: opts.options })
        return answer
      },
    },
  } as unknown as EngineInterface
  return { $, asked, values }
}

test('Antigravity is opt-in: out of the default pool and of a pool the person never named', async () => {
  expect(OPT_IN_ENGINES.has('agy')).toBe(true)
  expect(DEFAULT_POOL).not.toContain('agy')
  expect(DEFAULT_POOL).toEqual(ENGINES.filter(engine => engine !== 'agy'))
  expect(poolOf({ isOn: true, headModel: 'm', engine: 'auto' })).not.toContain('agy')
})

test('the Lead cannot add Antigravity to the pool on its own, but a pool the person chose with it keeps it', async () => {
  const auto = { isOn: true, headModel: 'm', engine: 'auto', engines: ['codex'] }
  expect(resolveHeadEngine(auto, 'agy')).toEqual({ deny: AGY_OFF })
  expect(resolveHeadEngine({ ...auto, engines: ['codex', 'agy'] }, 'agy')).toEqual({ engine: 'agy', isNew: false })
})

test('an Antigravity consent given before the warning no longer counts', async () => {
  expect(consentKey('agy')).toBe('consent-v2:agy')
  expect(consentKey('codex')).toBe('consent-v1:codex')
  const { $ } = fakeStore({ 'consent-v1:agy': true, 'consent-v1:codex': true })
  expect(await hasConsent($, 'm', false, 'agy')).toBe(false)
  expect(await hasConsent($, 'm', false, 'codex')).toBe(true)
  expect(await withoutUnconsentedOptIns($, ['codex', 'agy'])).toEqual({ kept: ['codex'], dropped: ['agy'] })
})

test('turning Antigravity on shows the account-risk warning and needs the explicit risk answer', async () => {
  expect(CONSENT_QUESTION('m', 'agy')).toContain(AGY_TERMS_WARNING)
  expect(AUTO_CONSENT_QUESTION(['codex', 'agy'])).toContain(AGY_TERMS_WARNING)
  expect(AUTO_CONSENT_QUESTION(['codex'])).not.toContain(AGY_TERMS_WARNING)

  const refused = fakeStore({}, CONSENT_YES)
  expect(await hasConsentAll(refused.$, ['codex', 'agy'], true)).toBe(false)
  expect(refused.asked[0]!.options).toContain(OPT_IN_CONSENT_YES)

  const accepted = fakeStore({}, OPT_IN_CONSENT_YES)
  expect(await hasConsent(accepted.$, 'm', true, 'agy')).toBe(true)
  expect(accepted.values['consent-v2:agy']).toBe(true)
  expect((await withoutUnconsentedOptIns(accepted.$, ['codex', 'agy'])).kept).toEqual(['codex', 'agy'])
})
