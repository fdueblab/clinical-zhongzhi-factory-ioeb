import type { DemoOptions } from '@/api/clinicalCreation'

export function ScenarioOptions({
  value,
  onChange,
}: {
  value: DemoOptions
  onChange: (next: DemoOptions) => void
}) {
  return (
    <fieldset className="text-sm">
      <legend className="mb-2">试用场景</legend>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked disabled />
          评估当前方案
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.compare}
            onChange={(event) => onChange({ ...value, compare: event.target.checked })}
          />
          比较备选方案
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={value.follow}
            onChange={(event) => onChange({ ...value, follow: event.target.checked })}
          />
          随访时重新评估
        </label>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        勾选的场景将出现在试用界面。此案例使用指南中的预置记录，文字备注不会改变计算方式。
      </p>
    </fieldset>
  )
}
