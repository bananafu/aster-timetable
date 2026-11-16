const hours = Array.from({ length: 24 }, (_, value) => String(value).padStart(2, '0'))
const minutes = Array.from({ length: 12 }, (_, value) => String(value * 5).padStart(2, '0'))

/** Shared OneOff-style time field. A legacy minute is available only while its original value is retained. */
export function FiveMinuteTimeField({ label, hour, minute, onHourChange, onMinuteChange,
  disabled = false, legacyMinute }: {
  label: '開始' | '結束'
  hour: string
  minute: string
  onHourChange: (value: string) => void
  onMinuteChange: (value: string) => void
  disabled?: boolean
  legacyMinute?: string
}) {
  return <fieldset disabled={disabled}><legend>{label}時間</legend>
    <label>{label}小時<select value={hour} onChange={(event) => onHourChange(event.target.value)}>
      {hours.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    <label>{label}分鐘<select value={minute} onChange={(event) => onMinuteChange(event.target.value)}>
      {legacyMinute && !minutes.includes(legacyMinute)
        && <option value={legacyMinute}>{legacyMinute}（原始值）</option>}
      {minutes.map((value) => <option key={value} value={value}>{value}</option>)}
    </select></label>
  </fieldset>
}
