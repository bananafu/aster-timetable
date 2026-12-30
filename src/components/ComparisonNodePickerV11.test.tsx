// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ComparisonNodePickerV11 } from './ComparisonNodePickerV11'
import { comparisonNodeValueV11 } from '../data/teachingPresentationV11'
import type { OutlineChapterV11 } from '../types/v11'

const chapters: OutlineChapterV11[] = [
  { id: 'first', name: '第五單元', order: 0, note: '', units: [{ id: 'a', name: '5-1', order: 0, note: '' }, { id: 'b', name: '5-2', order: 1, note: '' }] },
  { id: 'second', name: '第六單元', order: 1, note: '', units: [{ id: 'c', name: '6-1', order: 0, note: '' }] },
  { id: 'empty', name: '空單元', order: 2, note: '', units: [] },
]
const key = (kind: 'chapter' | 'unit', id: string) => comparisonNodeValueV11('plan-a', kind, id)
afterEach(() => { cleanup(); vi.restoreAllMocks() })
function mount(value = '') {
  const onChange = vi.fn(), result = render(<ComparisonNodePickerV11 outlineId="plan-a" chapters={chapters} value={value} onChange={onChange} />)
  const trigger = screen.getByRole('button', { name: '單元或章節' })
  fireEvent.click(trigger)
  return { trigger, onChange, result }
}
describe('comparison-only hierarchical selector', () => {
  it('starts collapsed, shows each parent once, and keeps independent expansion without selecting or closing', async () => {
    const f = mount(), tree = screen.getByRole('tree')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '全部授課章節' })))
    expect(within(tree).getAllByText('第五單元')).toHaveLength(1)
    expect(screen.queryByRole('treeitem', { name: '5-1' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '展開／收合 第五單元' }))
    fireEvent.click(screen.getByRole('button', { name: '展開／收合 第六單元' }))
    expect(screen.getByRole('treeitem', { name: '5-1' })).toBeTruthy()
    expect(screen.getByRole('treeitem', { name: '6-1' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '展開／收合 第五單元' }))
    expect(screen.queryByRole('treeitem', { name: '5-1' })).toBeNull()
    expect(screen.getByRole('treeitem', { name: '6-1' })).toBeTruthy()
    expect(f.onChange).not.toHaveBeenCalled(); expect(f.trigger.getAttribute('aria-expanded')).toBe('true')
  })
  it('selects a whole parent directly and preserves empty parent selection', () => {
    const f = mount()
    fireEvent.click(screen.getByRole('button', { name: '第五單元' }))
    expect(f.onChange).toHaveBeenCalledWith(key('chapter', 'first'))
    expect(screen.queryByRole('tree')).toBeNull(); expect(document.activeElement).toBe(f.trigger)
    fireEvent.click(f.trigger)
    fireEvent.click(screen.getByRole('button', { name: '空單元' }))
    expect(f.onChange).toHaveBeenLastCalledWith(key('chapter', 'empty'))
  })
  it('selects a child, closes, and reopens its parent while retaining identity and order', () => {
    const f = mount()
    fireEvent.click(screen.getByRole('button', { name: '展開／收合 第五單元' }))
    expect(within(screen.getByRole('group')).getAllByRole('treeitem').map((item) => item.textContent)).toEqual(['5-1', '5-2'])
    fireEvent.click(screen.getByRole('treeitem', { name: '5-2' }))
    expect(f.onChange).toHaveBeenCalledWith(key('unit', 'b')); expect(screen.queryByRole('tree')).toBeNull()
    f.result.rerender(<ComparisonNodePickerV11 outlineId="plan-a" chapters={chapters} value={key('unit', 'b')} onChange={f.onChange} />)
    fireEvent.click(f.trigger)
    expect(screen.getByRole('treeitem', { name: '5-2' }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('treeitem', { name: '第五單元' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('treeitem', { name: '第六單元' }).getAttribute('aria-expanded')).toBe('false')
  })
  it('supports arrows, Home/End, Enter, Escape and restored focus without accidental selection', async () => {
    const f = mount(), tree = screen.getByRole('tree')
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '全部授課章節' })))
    fireEvent.keyDown(tree, { key: 'ArrowDown' })
    expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '第五單元' }))
    fireEvent.keyDown(tree, { key: 'ArrowRight' })
    fireEvent.keyDown(tree, { key: 'ArrowRight' })
    expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '5-1' }))
    fireEvent.keyDown(tree, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '第五單元' }))
    fireEvent.keyDown(tree, { key: 'End' }); expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '空單元' }))
    fireEvent.keyDown(tree, { key: 'Home' }); expect(document.activeElement).toBe(screen.getByRole('treeitem', { name: '全部授課章節' }))
    fireEvent.keyDown(tree, { key: 'ArrowDown' }); fireEvent.keyDown(tree, { key: 'ArrowRight' })
    fireEvent.keyDown(tree, { key: 'Enter' })
    expect(f.onChange).toHaveBeenCalledWith(key('unit', 'a')); expect(document.activeElement).toBe(f.trigger)
    fireEvent.keyDown(f.trigger, { key: 'ArrowDown' })
    fireEvent.keyDown(screen.getByRole('tree'), { key: 'Escape' })
    expect(f.onChange).toHaveBeenCalledTimes(1); expect(screen.queryByRole('tree')).toBeNull(); expect(document.activeElement).toBe(f.trigger)
  })
  it('closes outside by pointer/touch or focus, supports all/empty choices and never opens when disabled', async () => {
    const f = mount()
    fireEvent.pointerDown(document.body, { pointerType: 'touch' })
    expect(screen.queryByRole('tree')).toBeNull(); expect(f.onChange).not.toHaveBeenCalled()
    fireEvent.click(f.trigger); fireEvent.click(screen.getByRole('treeitem', { name: '全部授課章節' }))
    expect(f.onChange).toHaveBeenCalledWith('')
    f.result.rerender(<><ComparisonNodePickerV11 outlineId="plan-a" chapters={[]} value="" onChange={f.onChange} /><button>Outside</button></>)
    fireEvent.click(screen.getByRole('button', { name: '單元或章節' }))
    expect(screen.getAllByRole('treeitem')).toHaveLength(1)
    screen.getByRole('button', { name: 'Outside' }).focus()
    await waitFor(() => expect(screen.queryByRole('tree')).toBeNull())
    f.result.rerender(<ComparisonNodePickerV11 outlineId="plan-a" chapters={[]} value="" onChange={f.onChange} disabled />)
    fireEvent.click(screen.getByRole('button', { name: '單元或章節' })); expect(screen.queryByRole('tree')).toBeNull()
  })
})
