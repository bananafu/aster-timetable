import type { OutlineChapterV11, OutlineUnitV11 } from '../types/v11'

// Decimal arithmetic follows the precision already representable by V11 numbers.
// BigInt is transient only; the document continues to contain ordinary numbers.
function decimal(value: number) {
  if (!Number.isFinite(value) || value < 0) throw new Error('預計授課節數須為有限的非負數。')
  const [mantissa, exponent = '0'] = value.toString().split('e')
  const [whole, fraction = ''] = mantissa.split('.')
  const scale = fraction.length - Number(exponent)
  return scale < 0 ? { digits: BigInt(whole + fraction) * 10n ** BigInt(-scale), scale: 0 }
    : { digits: BigInt(whole + fraction), scale }
}
function asNumber(digits: bigint, scale: number): number {
  const value = Number(`${digits}e-${scale}`)
  const actual = decimal(value)
  const common = Math.max(scale, actual.scale)
  if (digits * 10n ** BigInt(common - scale) !== actual.digits * 10n ** BigInt(common - actual.scale)) {
    throw new Error('此節數組合超出既有數值欄位可保留的精度，請調整節數。')
  }
  return value
}

/** An absent value stays absent; an explicitly configured zero stays zero. */
export function sumPlannedLessonsV11(nodes: readonly OutlineUnitV11[]): number | undefined {
  const values = nodes.flatMap((node) => node.plannedLessons === undefined ? [] : [decimal(node.plannedLessons)])
  if (!values.length) return undefined
  const scale = Math.max(...values.map((value) => value.scale))
  return asNumber(values.reduce((sum, value) => sum + value.digits * 10n ** BigInt(scale - value.scale), 0n), scale)
}

export function planLessonDistributionV11(total: number | undefined, count: number) {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('章節數量無效。')
  const value = total === undefined ? null : decimal(total)
  if (!value || !count) return { base: undefined, extra: undefined, increment: undefined, remainder: 0 }
  const base = value.digits / BigInt(count)
  const remainder = Number(value.digits % BigInt(count))
  return { base: asNumber(base, value.scale), extra: remainder ? asNumber(base + 1n, value.scale) : undefined,
    increment: asNumber(1n, value.scale), remainder }
}

/** Produces one complete candidate; incomplete or duplicate remainder choices cannot be applied. */
export function distributeOutlineLessonsV11(chapter: OutlineChapterV11, total: number | undefined,
  selectedIds: readonly string[] = []): OutlineChapterV11 {
  const plan = planLessonDistributionV11(total, chapter.units.length)
  const ids = new Set(selectedIds)
  if (ids.size !== selectedIds.length || ids.size !== plan.remainder
    || chapter.units.some((node, index) => chapter.units.findIndex((other) => other.id === node.id) !== index)
    || selectedIds.some((id) => !chapter.units.some((node) => node.id === id))) {
    throw new Error('請完成全部剩餘節數分配，且每個章節只能選取一次。')
  }
  const result = { ...chapter, plannedLessons: total,
    units: chapter.units.map((node) => ({ ...node, plannedLessons: ids.has(node.id) ? plan.extra : plan.base })) }
  if (result.units.length && sumPlannedLessonsV11(result.units) !== total) throw new Error('節數分配驗證失敗，原設定已保留。')
  return result
}

/** A chapter-driven edit only changes this parent, never a historical revision or another plan. */
export function recalculateOutlineLessonsV11(chapter: OutlineChapterV11, units: OutlineUnitV11[]): OutlineChapterV11 {
  const total = sumPlannedLessonsV11(units)
  return { ...chapter, units, plannedLessons: total ?? (!units.length
    && chapter.units.some((node) => node.plannedLessons !== undefined) ? 0 : undefined) }
}

/** Read-only legacy presentation must remain readable even if an old sum exceeds number precision. */
export function displayPlannedLessonSumV11(nodes: readonly OutlineUnitV11[]): number {
  try { return sumPlannedLessonsV11(nodes) ?? 0 }
  catch { return nodes.reduce((sum, node) => sum + (node.plannedLessons ?? 0), 0) }
}
