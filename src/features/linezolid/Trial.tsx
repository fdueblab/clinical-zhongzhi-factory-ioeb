import { useReducer, useRef, useState } from 'react'
import { ArrowRight, Check, Clipboard, RotateCcw, Pencil, BookOpen, Info, FileText } from 'lucide-react'
import { runClinicalAlgorithm } from '@/api/services'
import { allowedStages, matchesExample, startTrial, trialReducer, type DemoCase, type Stage } from './model'
import { contexts, headings, manual } from './library'
import './demo.css'

const measures = [
  ['age', '年龄', '岁'],
  ['sex', '性别', ''],
  ['weight', '体重', 'kg'],
  ['height', '身高', 'cm'],
  ['tb', '总胆红素', 'μmol/L'],
  ['scr', '血清肌酐', 'μmol/L'],
] as const
const doseCols = [
  ['start', '首次给药', ''],
  ['end', '末次给药', ''],
  ['dose', '剂量', 'mg'],
  ['interval', '间隔', 'h'],
  ['route', '给药方式', ''],
  ['duration', '输注时长', 'h'],
] as const
const sampleCols = [
  ['time', '采血时间', ''],
  ['conc', '实测血药浓度', 'mg/L'],
] as const
const labels = ['查看当前方案结果', '查看备选方案预测', '查看随访复评结果']
const names = ['当前方案估计', '备选方案预测', '随访重新估计']
const actions = ['', '加入备选方案', '载入随访记录']
const shortNotes = [
  '当前估计使用了本次采样的实测浓度。',
  '备选预测沿用之前的采样，第二行是拟定的方案。',
  '随访估计使用了更新的化验指标和血药浓度。',
]
const pages = ['2', '3', '3']

type TrialProps = { modelId: string; version: number; scenarios: string[] }

export default function Trial({ modelId, version, scenarios }: TrialProps) {
  const enabled = allowedStages(headings, scenarios)
  if (!modelId || !Number.isSafeInteger(version) || version < 1 || enabled.length === 0) {
    return (
      <p role="alert" className="linezolid-demo text-amber-700">
        当前版本没有可试用的指南示例。
      </p>
    )
  }
  return (
    <TrialSession
      key={JSON.stringify([modelId, version, enabled])}
      modelId={modelId}
      version={version}
      enabled={enabled}
    />
  )
}

function TrialSession({ modelId, version, enabled }: Omit<TrialProps, 'scenarios'> & { enabled: Stage[] }) {
  const [{ stage, data, shown, pending, error }, dispatch] = useReducer(trialReducer, enabled[0], startTrial)
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const [edit, setEdit] = useState(false)
  const [copied, setCopied] = useState('')
  const [fallback, setFallback] = useState('')
  const copyAttempt = useRef(0)
  const exposure = useRef<HTMLElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const matches = matchesExample(stage, data)
  const value = shown[stage]
  const active = matches && value !== undefined
  const next = enabled[enabled.indexOf(stage) + 1]
  const scale = Math.max(1, ...enabled.map((i) => shown[i] ?? 0))

  function clearCopy() {
    // 异步剪贴板请求可能在切换方案后才返回。
    copyAttempt.current++
    setCopied('')
    setFallback('')
  }
  function begin(s: Stage, reset = false) {
    dispatch({ type: 'stage', stage: s, reset })
    setEdit(false)
    clearCopy()
    controls.current?.scrollIntoView({ block: 'nearest' })
  }
  function update(nextData: DemoCase) {
    dispatch({ type: 'edit', data: nextData })
    clearCopy()
  }
  function updatePatient(key: keyof DemoCase['patient'], v: string) {
    update({ ...data, patient: { ...data.patient, [key]: v } })
  }
  function field(name: string, v: string, fn: (v: string) => void, kind = 'text') {
    return (
      <input
        className="rowInput"
        aria-label={name}
        value={v}
        type={kind}
        maxLength={kind === 'text' ? 18 : undefined}
        autoComplete="off"
        onChange={(e) => fn(e.target.value)}
      />
    )
  }
  async function run() {
    // 服务端同一账号只允许一次运行。切换场景后，旧请求会被 reducer 丢弃。
    if (locked.current || !matches || !enabled.includes(stage)) return
    locked.current = true
    setBusy(true)
    setEdit(false)
    clearCopy()
    const request = { version, scenario: headings[stage] }
    dispatch({ type: 'request', request })
    try {
      const response = await runClinicalAlgorithm(modelId, { scenario: headings[stage] }, version, {})
      dispatch({ type: 'receive', request, response })
    } catch (cause) {
      dispatch({ type: 'failure', request, cause })
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  async function copy() {
    if (!active) return
    clearCopy()
    const attempt = copyAttempt.current
    const report = [
      '众智工场医疗版 · 利奈唑胺指南示例，仅供演示，不用于诊疗。',
      '模型版本 ' + version,
      '稳态 24 小时药物暴露量（AUCss,24h）',
      ...enabled.filter((i) => shown[i] !== undefined).map((i) => names[i] + '　' + shown[i] + ' mg·h/L'),
      '参考来源　Linezolid AUC Calculator 使用指南第 2–3 页',
    ].join('\n')
    try {
      await navigator.clipboard.writeText(report)
      if (attempt === copyAttempt.current) setCopied('已复制示例结果')
    } catch {
      if (attempt === copyAttempt.current) setFallback(report)
    }
  }
  return (
    <div className="cw-panel linezolid-demo">
      <div className="track" ref={controls} role="group" aria-label="指南示例">
        {enabled.map((i) => (
          <button type="button" key={i} aria-pressed={i === stage} onClick={() => i !== stage && begin(i)}>
            {shown[i] !== undefined && <Check size={14} />}
            {headings[i]}
          </button>
        ))}
        <button type="button" className="link" onClick={() => begin(enabled[0], true)}>
          <RotateCcw size={14} />
          重新演示
        </button>
      </div>
      <div className="trialLayout">
        <div className="records">
          <div className="tblHead">
            <p className="hint">{contexts[stage]}</p>
            <button
              type="button"
              className="link"
              onClick={() => {
                setEdit(!edit)
                clearCopy()
              }}
            >
              <Pencil size={14} />
              {edit ? '完成编辑' : '编辑示例'}
            </button>
          </div>
          {edit && (
            <p className="editnote">
              仅用于调整示例，请勿输入真实患者信息。
              <button type="button" className="link" onClick={() => begin(stage)}>
                恢复原例
              </button>
            </p>
          )}
          <h3>基础信息与化验指标</h3>
          <div className="measures">
            {measures.map(([k, label, u]) => (
              <div key={k} className={stage === 2 && (k === 'tb' || k === 'scr') ? 'fresh' : ''}>
                <span>{label}</span>
                <div>
                  {edit ? (
                    field(label, data.patient[k], (v) => updatePatient(k, v))
                  ) : (
                    <strong>{data.patient[k]}</strong>
                  )}{' '}
                  <small>{u}</small>
                </div>
              </div>
            ))}
          </div>
          <div className="tblHead">
            <h3>给药记录</h3>
            <small>24 小时制</small>
          </div>
          <div className="tableScroll">
            <table>
              <thead>
                <tr>
                  {doseCols.map(([k, label, u]) => (
                    <th key={k}>
                      {label}
                      {u && <small> ({u})</small>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.doses.map((d, i) => (
                  <tr key={i} className={i === 1 || stage === 2 ? 'marked' : ''}>
                    {doseCols.map(([k, label, u]) => (
                      <td key={k} data-tip={label + (u ? ' (' + u + ')' : '')}>
                        {edit
                          ? field(
                              '第' + (i + 1) + '条' + label,
                              d[k],
                              (v) =>
                                update({
                                  ...data,
                                  doses: data.doses.map((r, j) => (i === j ? { ...r, [k]: v } : r)),
                                }),
                              k === 'start' || k === 'end' ? 'datetime-local' : 'text',
                            )
                          : k === 'start' || k === 'end'
                          ? d[k].replace('T', ' ')
                          : d[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {stage === 1 && <p className="rowNote">浅蓝色行是备选方案。</p>}
          <div className="tblHead">
            <h3>血药浓度监测</h3>
            <small>{stage === 2 ? '随访采样' : stage === 1 ? '沿用首次采样' : '首次采样'}</small>
          </div>
          <div className="tableScroll">
            <table>
              <thead>
                <tr>
                  {sampleCols.map(([k, label, u]) => (
                    <th key={k}>
                      {label}
                      {u && <small> ({u})</small>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.samples.map((r, i) => (
                  <tr key={i} className={stage === 2 ? 'marked' : ''}>
                    {sampleCols.map(([k, label, u]) => (
                      <td key={k} data-tip={label + (u ? ' (' + u + ')' : '')}>
                        {edit
                          ? field(
                              label,
                              r[k],
                              (v) => update({ ...data, samples: [{ ...r, [k]: v }] }),
                              k === 'time' ? 'datetime-local' : 'text',
                            )
                          : k === 'time'
                          ? r[k].replace('T', ' ')
                          : r[k]}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bottomControls">
            <a href={manual + '#page=' + pages[stage]} target="_blank" rel="noopener noreferrer">
              <BookOpen size={15} />
              指南第 {pages[stage]} 页
            </a>
            {matches ? (
              <button
                type="button"
                disabled={busy}
                className={active ? 'cw-button secondary' : 'cw-button'}
                onClick={() => {
                  void run()
                  exposure.current?.scrollIntoView({ block: 'nearest' })
                }}
              >
                {pending
                  ? '正在运行…'
                  : busy
                  ? '等待上次运行完成…'
                  : active
                  ? '重新查看本次结果'
                  : labels[stage]}
                {!busy && <ArrowRight size={15} />}
              </button>
            ) : (
              <button type="button" className="cw-button" onClick={() => begin(stage)}>
                恢复指南示例
              </button>
            )}
          </div>
        </div>
        <aside ref={exposure} className="cw-trial-result readout" aria-live="polite" aria-busy={!!pending}>
          <h3>稳态 24 小时药物暴露量</h3>
          <p className="unit">
            AUC<sub>ss,24h</sub>　·　mg·h/L
          </p>
          {!matches ? (
            <div className="notice" role="status">
              <Info size={18} />
              <strong>输入已变更</strong>
              <p>仅可运行指南中的固定示例。恢复示例后可查看相应结果。</p>
            </div>
          ) : (
            <>
              {error && (
                <p role="alert" className="runError">
                  {error}
                </p>
              )}
              <div className={'metric ' + (active ? 'revealed' : '')}>
                <p>{names[stage]}</p>
                <div>
                  <strong data-testid="auc">{active ? value : '—'}</strong>
                  {active && <span>mg·h/L</span>}
                </div>
                <small>
                  {active
                    ? shortNotes[stage]
                    : pending
                    ? '正在等待模型返回结果。'
                    : '核对示例记录后，查看本次结果。'}
                </small>
              </div>
              {enabled.length > 1 && (
                <div className="compare">
                  <h3>结果对照</h3>
                  {enabled.map((i) => (
                    <div className={'barRow ' + (i === stage ? 'selected' : '')} key={i}>
                      <span>{headings[i]}</span>
                      <div className="rail">
                        <i style={{ width: String(((shown[i] ?? 0) / scale) * 100) + '%' }} />
                      </div>
                      <b>{shown[i] ?? '—'}</b>
                    </div>
                  ))}
                </div>
              )}
              {active && (
                <div className="nextActions">
                  {next !== undefined && (
                    <button type="button" className="cw-button" onClick={() => begin(next)}>
                      {actions[next]}
                      <ArrowRight size={16} />
                    </button>
                  )}
                  <button type="button" className="link" onClick={copy}>
                    <Clipboard size={15} />
                    {copied || '复制示例结果'}
                  </button>
                  {fallback && (
                    <textarea
                      aria-label="手动复制示例结果"
                      readOnly
                      value={fallback}
                      onFocus={(e) => e.currentTarget.select()}
                    />
                  )}
                </div>
              )}
            </>
          )}
          <p className="boundary">
            <FileText size={15} />
            指南预置结果，仅供演示，不用于诊疗。
          </p>
        </aside>
      </div>
    </div>
  )
}
