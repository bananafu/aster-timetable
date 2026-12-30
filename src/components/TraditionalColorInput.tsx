import { useId, type InputHTMLAttributes } from 'react'
import { SCHOOL_TRADITIONAL_COLORS, SUBJECT_TRADITIONAL_COLORS } from '../data/traditionalColors'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'list'>
function ColorInput({ colors, ...props }: Props & { colors: readonly { name: string; main: string }[] }) {
  const id = useId()
  return <><input {...props} type="color" list={id} /><datalist id={id}>
    {colors.map((color) => <option key={color.main} value={color.main} label={color.name} />)}
  </datalist></>
}
export function SchoolColorInput(props: Props) { return <ColorInput {...props} colors={SCHOOL_TRADITIONAL_COLORS} /> }
export function SubjectColorInput(props: Props) { return <ColorInput {...props} colors={Object.values(SUBJECT_TRADITIONAL_COLORS)} /> }
