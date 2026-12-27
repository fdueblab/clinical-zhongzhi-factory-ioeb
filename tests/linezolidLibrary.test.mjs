import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'

const compiled = ts.transpileModule(
  readFileSync(new URL('../src/features/linezolid/library.ts', import.meta.url), 'utf8'),
  { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 } },
).outputText
const { headings, linezolidCard, linezolidOptions, linezolidScenarios } = await import(
  'data:text/javascript,' + encodeURIComponent(compiled)
)

const catalog = { paperId: 'linezolid-ltr-demo', paperVersion: '1', sourceType: 'example' }
const job = { mode: 'paper', intake: { catalog } }

test('only the versioned catalog example gets scenario selection, never uploads or regular tasks', () => {
  assert.deepEqual(linezolidOptions(job), { compare: true, follow: true })
  const demoOptions = { compare: true, follow: false }
  assert.deepEqual(
    linezolidOptions({ ...job, intake: { catalog: { ...catalog, demoOptions } } }),
    demoOptions,
  )
  for (const other of [
    null,
    { ...job, mode: 'conversation' },
    { ...job, intake: {} },
    { ...job, intake: { catalog: { ...catalog, paperVersion: '2' } } },
    { ...job, intake: { catalog: { ...catalog, paperId: 'abc2sph' } } },
    { ...job, name: '利奈唑胺个体暴露评估工具', intake: { catalog: { ...catalog, sourceType: 'paper' } } },
  ])
    assert.equal(linezolidOptions(other), undefined)
})

function fixture(scenarios) {
  const sourceSha256 = 'a'.repeat(64)
  return {
    status: 'ready',
    version: 1,
    codeSha256: sourceSha256,
    source: { presetDemo: { ...catalog, sourceSha256, artifactVersion: 1, demoOnly: true, scenarios } },
    spec: {
      inputs: [{ name: 'scenario', type: 'string', options: [...scenarios] }],
      output: { type: 'object' },
    },
  }
}

test('the generated artifact controls the trial view and available scenarios', () => {
  for (const selection of [[headings[0]], headings.slice(0, 2), [headings[0], headings[2]], headings]) {
    assert.deepEqual(linezolidScenarios(fixture(selection)), selection)
  }
})

test('generic trials, edited versions and inconsistent artifacts retain the ordinary form', () => {
  const base = fixture(headings)
  for (const item of [
    null,
    { ...base, source: {} },
    { ...base, source: undefined },
    { ...base, status: 'draft' },
    { ...base, version: 2 },
    { ...base, codeSha256: 'b'.repeat(64) },
    fixture([]),
    fixture([headings[1]]),
    fixture([headings[0], headings[0]]),
    fixture([...headings, 'other']),
    { ...base, spec: { ...base.spec, inputs: [] } },
    { ...base, spec: { ...base.spec, inputs: [{ ...base.spec.inputs[0], name: 'unknown' }] } },
    { ...base, spec: { ...base.spec, inputs: [{ ...base.spec.inputs[0], options: [headings[0]] }] } },
    ...[{ paperId: 'abc2sph' }, { paperVersion: '2' }, { demoOnly: false }, { demoOnly: 'false' }].map(
      (change) => ({
        ...base,
        source: { presetDemo: { ...base.source.presetDemo, ...change } },
      }),
    ),
  ])
    assert.equal(linezolidScenarios(item), undefined)
})

test('only the identified preset uses its clinical description on a standard model card', () => {
  const card = { ...catalog, demoOnly: true, inputs: '记录', output: '结果', specialty: '外科' }
  assert.equal(linezolidCard(card), card)
  for (const v of [
    null,
    { ...card, paperId: 'abc2sph' },
    { ...card, paperVersion: '2' },
    { ...card, demoOnly: false },
    { ...card, inputs: {} },
  ])
    assert.equal(linezolidCard(v), undefined)
})
