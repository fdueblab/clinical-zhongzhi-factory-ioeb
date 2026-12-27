import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

const source = readFileSync(new URL('../src/features/linezolid/model.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText
const { allowedStages, example, matchesExample, startTrial, trialReducer } = await import(
  'data:text/javascript,' + encodeURIComponent(compiled)
)

const headings = ['当前方案', '备选方案', '随访复评']
const requestFor = (stage) => ({ version: 7, scenario: headings[stage] })
const responseFor = (stage, value) => ({
  version: 7,
  status: 'success',
  result: {
    demoOnly: true,
    scenario: headings[stage],
    inputs_used: example(stage),
    auc_ss_24h: value,
    unit: 'mg·h/L',
  },
})
const submit = (state) => trialReducer(state, { type: 'request', request: requestFor(state.stage) })
const receive = (state, response) =>
  trialReducer(state, { type: 'receive', request: state.pending, response })

test('available stages respect the model spec and follow the order in the guide', () => {
  assert.deepEqual(allowedStages(headings, ['随访复评', '当前方案']), [0, 2])
  assert.deepEqual(allowedStages(headings, ['备选方案', '备选方案', '未知']), [1])
  assert.deepEqual(allowedStages(headings, []), [])
})

test('each preset matches only its own stage', () => {
  for (const stage of [0, 1, 2]) {
    for (const other of [0, 1, 2, 3]) {
      assert.equal(matchesExample(other, example(stage)), stage === other)
    }
  }
})

test('all input fields are checked and edits cannot mutate the reference cases', () => {
  for (const stage of [0, 1, 2]) {
    const data = example(stage)
    const original = structuredClone(data)
    for (const record of [data.patient, ...data.doses, ...data.samples]) {
      for (const [key, value] of Object.entries(record)) {
        record[key] = value + 'X'
        assert.equal(matchesExample(stage, data), false, key)
        assert.deepEqual(example(stage), original)
        record[key] = value
      }
    }
  }
})

test('numeric text tolerates redundant decimal zeros without floating point rounding', () => {
  const data = example(0)
  data.patient.age = '073.0'
  data.samples[0].conc = '09.6'
  assert.equal(matchesExample(0, data), true)
  for (const invalid of ['9.6000000000000001', '9.6e0', '9,60', '9.6 ', '', 9.6, null]) {
    data.samples[0].conc = invalid
    assert.equal(matchesExample(0, data), false)
  }
})

test('incomplete, extra or reordered records do not match', () => {
  const data = example(1)
  assert.equal(matchesExample(1, { ...data, doses: data.doses.slice(0, 1) }), false)
  assert.equal(matchesExample(1, { ...data, doses: [...data.doses].reverse() }), false)
  assert.equal(matchesExample(1, { ...data, samples: [...data.samples, ...data.samples] }), false)
  assert.equal(matchesExample(1, { ...data, unexpected: true }), false)
  assert.equal(matchesExample(1, { ...data, samples: { ...data.samples } }), false)
  delete data.patient.sex
  assert.equal(matchesExample(1, data), false)
})

test('only a successful run can populate a result, including after a new run', () => {
  let state = startTrial(0)
  for (const stage of [0, 1, 2]) {
    state = submit(trialReducer(state, { type: 'stage', stage }))
    assert.equal(state.shown[stage], undefined)
    assert.equal(submit(state), state)
    const value = 10.25 + stage
    state = receive(state, responseFor(stage, value))
    assert.equal(state.shown[stage], value)
    assert.equal(state.pending, undefined)
  }
  state = trialReducer(state, { type: 'stage', stage: 0 })
  assert.deepEqual(state.shown, { 0: 10.25, 1: 11.25, 2: 12.25 })
  state = submit(state)
  assert.equal(state.shown[0], undefined)
  state = receive(state, responseFor(0, 9))
  assert.equal(state.shown[0], 9)
  assert.deepEqual(trialReducer(state, { type: 'stage', stage: 0, reset: true }), startTrial(0))
})

test('an edit clears all results and prevents running a changed example', () => {
  let state = receive(submit(startTrial(0)), responseFor(0, 5))
  state = submit(trialReducer(state, { type: 'stage', stage: 1 }))
  const request = state.pending
  const data = example(1)
  data.doses[1].dose = '401'
  state = trialReducer(state, { type: 'edit', data })
  assert.deepEqual(state.shown, {})
  assert.equal(submit(state), state)
  assert.equal(trialReducer(state, { type: 'receive', request, response: responseFor(1, 6) }), state)
  state = trialReducer(state, { type: 'stage', stage: 1 })
  assert.deepEqual(state.data, example(1))
  assert.deepEqual(state.shown, {})
})

test('a late success or error cannot overwrite a newer run for the same scenario', () => {
  let state = submit(startTrial(0))
  const request = state.pending
  state = trialReducer(state, { type: 'stage', stage: 1 })
  state = submit(trialReducer(state, { type: 'stage', stage: 0 }))
  assert.notEqual(request, state.pending)
  assert.equal(trialReducer(state, { type: 'receive', request, response: responseFor(0, 3) }), state)
  assert.equal(trialReducer(state, { type: 'failure', request, cause: new Error('timeout') }), state)
  assert.equal(receive(state, responseFor(0, 4)).shown[0], 4)
})

test('missing, unverified, wrong-scenario and malformed API results are never displayed', () => {
  const state = submit(startTrial(1))
  const valid = responseFor(1, 10)
  const invalidFields = [
    { demoOnly: false },
    { demoOnly: 'true' },
    { scenario: headings[0] },
    { unit: 'mg/L' },
    { inputs_used: example(0) },
    { inputs_used: null },
    ...[0, -1, NaN, Infinity, undefined, '10', true].map((auc_ss_24h) => ({ auc_ss_24h })),
  ]
  const malformed = [
    null,
    {},
    { ...valid, status: 'error' },
    { ...valid, result: null },
    ...invalidFields.map((fields) => ({ ...valid, result: { ...valid.result, ...fields } })),
  ]
  for (const response of malformed) {
    const next = receive(state, response)
    assert.ok(next.error)
    assert.deepEqual(next.shown, {})
    assert.equal(next.pending, undefined)
  }
})

test('failed retries hide the old result and a version change clears comparisons', () => {
  let state = receive(submit(startTrial(0)), responseFor(0, 2))
  state = receive(submit(trialReducer(state, { type: 'stage', stage: 2 })), responseFor(2, 3))
  state = submit(state)
  const failed = trialReducer(state, { type: 'failure', request: state.pending, cause: new Error('network') })
  assert.deepEqual(failed.shown, { 0: 2 })
  assert.ok(failed.error)
  assert.equal(submit(failed).error, undefined)
  for (const mismatch of [
    receive(state, { ...responseFor(2, 4), version: 8 }),
    trialReducer(state, { type: 'failure', request: state.pending, cause: new Error('模型版本已更新') }),
  ]) {
    assert.deepEqual(mismatch.shown, {})
    assert.match(mismatch.error, /刷新/)
  }
})
