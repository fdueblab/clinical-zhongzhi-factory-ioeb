// 只存放指南的示例输入，结果由对应版本的模型返回。
export type Stage = 0 | 1 | 2

export type DemoCase = {
  patient: {
    age: string
    sex: string
    weight: string
    height: string
    tb: string
    scr: string
  }
  doses: {
    start: string
    end: string
    dose: string
    interval: string
    route: string
    duration: string
  }[]
  samples: { time: string; conc: string }[]
}

const first: DemoCase = {
  patient: { age: '73', sex: '男', weight: '50', height: '170', tb: '95.7', scr: '107' },
  doses: [
    {
      start: '2024-06-26T20:00',
      end: '2024-06-29T08:00',
      dose: '600',
      interval: '12',
      route: '静脉输注',
      duration: '2',
    },
  ],
  samples: [{ time: '2024-06-29T04:40', conc: '9.60' }],
}

const cases: Record<Stage, DemoCase> = {
  0: first,
  1: {
    ...first,
    doses: [
      ...first.doses,
      {
        start: '2024-06-29T20:00',
        end: '2024-07-04T08:00',
        dose: '400',
        interval: '12',
        route: '静脉输注',
        duration: '1.5',
      },
    ],
  },
  2: {
    patient: { ...first.patient, tb: '77.2', scr: '89' },
    doses: [
      {
        start: '2024-06-30T08:00',
        end: '2024-07-03T08:01',
        dose: '400',
        interval: '12',
        route: '静脉输注',
        duration: '1.5',
      },
    ],
    samples: [{ time: '2024-07-02T04:50', conc: '5.70' }],
  },
}

export function example(stage: Stage): DemoCase {
  const { patient, doses, samples } = cases[stage]
  return {
    patient: { ...patient },
    doses: doses.map((row) => ({ ...row })),
    samples: samples.map((row) => ({ ...row })),
  }
}

// 只去掉十进制表示中多余的零，避免浮点舍入把不同输入判为相同。
function canonical(value: string): string {
  if (!/^\d+(?:\.\d*)?$/.test(value)) return value
  const [integer, fraction = ''] = value.split('.')
  return integer.replace(/^0+(?=\d)/, '') + '.' + fraction.replace(/0+$/, '')
}

function matches(expected: unknown, actual: unknown): boolean {
  if (typeof expected === 'string') {
    return typeof actual === 'string' && canonical(expected) === canonical(actual)
  }
  if (!expected || typeof expected !== 'object' || !actual || typeof actual !== 'object') return false
  if (Array.isArray(expected) !== Array.isArray(actual)) return false
  if (Array.isArray(expected) && (!Array.isArray(actual) || actual.length !== expected.length)) return false
  const keys = Object.keys(expected)
  return (
    keys.length === Object.keys(actual).length &&
    keys.every(
      (key) =>
        Object.prototype.hasOwnProperty.call(actual, key) &&
        matches((expected as Record<string, unknown>)[key], (actual as Record<string, unknown>)[key]),
    )
  )
}

export function matchesExample(stage: Stage, data: unknown): boolean {
  return matches(cases[stage], data)
}

export function allowedStages(headings: string[], scenarios: string[]): Stage[] {
  return ([0, 1, 2] as Stage[]).filter((stage) => scenarios.includes(headings[stage]))
}

type TrialRequest = { scenario: string; version: number }

type TrialState = {
  stage: Stage
  data: DemoCase
  shown: Partial<Record<Stage, number>>
  pending?: TrialRequest
  error?: string
}

type TrialAction =
  | { type: 'stage'; stage: Stage; reset?: boolean }
  | { type: 'edit'; data: DemoCase }
  | { type: 'request'; request: TrialRequest }
  | { type: 'receive'; request: TrialRequest; response: unknown }
  | { type: 'failure'; request: TrialRequest; cause: unknown }

export function startTrial(stage: Stage): TrialState {
  return { stage, data: example(stage), shown: {} }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

const versionError = '模型版本已变化，请刷新页面后重新试用。'

// 切换、重置、修改会使当前请求失效。即使回到同一场景，也不能复用早先的响应。
export function trialReducer(state: TrialState, action: TrialAction): TrialState {
  switch (action.type) {
    case 'stage':
      return { ...startTrial(action.stage), shown: action.reset ? {} : state.shown }
    case 'edit':
      return { stage: state.stage, data: action.data, shown: {} }
    case 'request': {
      if (state.pending || !matchesExample(state.stage, state.data)) return state
      const shown = { ...state.shown }
      delete shown[state.stage]
      return { ...state, shown, pending: action.request, error: undefined }
    }
    case 'failure': {
      if (!state.pending || state.pending !== action.request) return state
      const message = action.cause instanceof Error ? action.cause.message : ''
      if (message.includes('版本已更新')) return { ...startTrial(state.stage), error: versionError }
      const error = message.includes('过于频繁')
        ? '请稍后再试，当前账号的请求过于频繁。'
        : message.includes('无权运行')
        ? '当前账号无法运行此模型，请检查试用权限。'
        : '本次试用未能完成，请稍后重试。'
      return { ...state, pending: undefined, error }
    }
    case 'receive': {
      if (!state.pending || state.pending !== action.request) return state
      const { response, request } = action
      if (!isRecord(response) || !Number.isSafeInteger(response.version)) {
        return { ...state, pending: undefined, error: '未收到可核对版本的模型结果，请稍后重试。' }
      }
      if (response.version !== request.version) {
        return { ...startTrial(state.stage), error: versionError }
      }
      const result = response.result
      if (
        (response.status !== undefined && response.status !== 'success') ||
        !isRecord(result) ||
        result.demoOnly !== true ||
        result.scenario !== request.scenario ||
        result.unit !== 'mg·h/L' ||
        typeof result.auc_ss_24h !== 'number' ||
        !Number.isFinite(result.auc_ss_24h) ||
        result.auc_ss_24h <= 0 ||
        !matchesExample(state.stage, state.data) ||
        !matches(state.data, result.inputs_used)
      ) {
        return {
          ...state,
          pending: undefined,
          error: '返回内容与指南示例不符，已停止展示本次结果。请核对模型版本后重试。',
        }
      }
      return { ...state, pending: undefined, shown: { ...state.shown, [state.stage]: result.auc_ss_24h } }
    }
  }
}
