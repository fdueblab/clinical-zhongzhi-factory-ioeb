import type { CreationJob, DemoOptions } from '@/api/clinicalCreation'
import type { ClinicalCard } from '@/lib/clinical'
import type { ClinicalAlgorithmArtifact } from '@/api/services'

const paperId = 'linezolid-ltr-demo'
const paperVersion = '1'

export const article = 'https://doi.org/10.1093/jac/dkaf147'
export const manual = 'https://optimaldose.shinyapps.io/LinezolidAUC/userguide.pdf'
export const headings = ['当前方案', '备选方案', '随访复评']
export const contexts = [
  '根据给药记录和实测浓度，估计当前方案的药物暴露。',
  '保留原有采样记录，加入医生拟定的备选方案。',
  '换用随访时的化验指标、实际给药记录和新采样结果。',
]

export function linezolidCard(card: ClinicalCard | null) {
  if (
    card?.paperId === paperId &&
    card.paperVersion === paperVersion &&
    'demoOnly' in card &&
    card.demoOnly === true &&
    [card.inputs, card.output, card.specialty].every((text) => typeof text === 'string')
  )
    return card
}

export function linezolidOptions(job: CreationJob | null): DemoOptions | undefined {
  const catalog = job?.intake.catalog
  if (
    job?.mode !== 'paper' ||
    catalog?.sourceType !== 'example' ||
    catalog.paperId !== paperId ||
    catalog.paperVersion !== paperVersion
  )
    return
  return catalog.demoOptions ?? { compare: true, follow: true }
}

// Only an explicitly versioned preset with a compatible input contract has a
// dedicated renderer. Reconfigured models can always use the standard form.
export function linezolidScenarios(artifact: ClinicalAlgorithmArtifact | null): string[] | undefined {
  const preset = artifact?.source?.presetDemo
  if (
    !artifact ||
    artifact.status !== 'ready' ||
    preset?.demoOnly !== true ||
    preset.paperId !== paperId ||
    preset.paperVersion !== paperVersion
  )
    return
  if (
    artifact.version !== preset.artifactVersion ||
    !artifact.codeSha256 ||
    artifact.codeSha256 !== preset.sourceSha256
  )
    return
  const { inputs, output } = artifact.spec
  const field = inputs[0]
  if (
    inputs.length !== 1 ||
    field.name !== 'scenario' ||
    field.type !== 'string' ||
    field.unit ||
    output?.type !== 'object'
  )
    return
  const options = field.options
  if (
    !Array.isArray(options) ||
    !options.includes(headings[0]) ||
    !options.every((name) => headings.includes(name)) ||
    new Set(options).size !== options.length
  )
    return
  if (
    !Array.isArray(preset.scenarios) ||
    options.length !== preset.scenarios.length ||
    !options.every((name, i) => name === preset.scenarios[i])
  )
    return
  return options
}
