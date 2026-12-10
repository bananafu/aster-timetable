import type { AppDataV11 } from '../types/v11'
import { checkV11Evidence, persistAppDataV11, type V11Expected, type V11Receipt,
  V11PersistenceError } from './storageV11'
import { assignOutlineV11, copyOutlineV11, correctTeachingTimeV11, createOutlineV11,
  createTeachingSessionV11, editTeachingSessionV11, permanentlyDeleteTeachingSessionV11,
  publishOutlineRevisionV11, relinkTeachingSessionV11, setManualAllocationV11,
  setTeachingSessionStatusV11, setUnitProgressV11 } from './teachingDomainV11'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>
export interface V11HostSnapshot { data: AppDataV11; expected: V11Expected }
type First<T extends (data: AppDataV11, ...args: never[]) => AppDataV11> = Parameters<T>[1]
function todayInTaipei(): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Taipei', year: 'numeric',
    month: '2-digit', day: '2-digit' }).formatToParts(new Date())
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

/** Isolated V11 Host port. No production composition mounts this during R5-D-5B. */
export function createTeachingHostV11(storage: Store) {
  async function read(): Promise<V11HostSnapshot> {
    const loaded = await checkV11Evidence(storage)
    if (loaded.status !== 'active' || !loaded.document || !loaded.raw
      || !loaded.metadata || !loaded.metadataRaw) throw new V11PersistenceError(loaded.status)
    return { data: loaded.document, expected: { raw: loaded.raw,
      metadataRaw: loaded.metadataRaw, revision: loaded.metadata.revision } }
  }
  async function apply(snapshot: V11HostSnapshot, mutation: (data: AppDataV11) => AppDataV11,
    highRisk = false): Promise<V11Receipt> {
    return persistAppDataV11(storage, snapshot.data, mutation, snapshot.expected,
      highRisk ? 'delete-teaching-session' : 'ordinary-update')
  }
  return {
    read,
    createOutline: (snapshot: V11HostSnapshot, input: First<typeof createOutlineV11>) =>
      apply(snapshot, (data) => createOutlineV11(data, input)),
    publishOutline: (snapshot: V11HostSnapshot, input: First<typeof publishOutlineRevisionV11>) =>
      apply(snapshot, (data) => publishOutlineRevisionV11(data, input)),
    copyOutline: (snapshot: V11HostSnapshot, input: First<typeof copyOutlineV11>) =>
      apply(snapshot, (data) => copyOutlineV11(data, input)),
    assignOutline: (snapshot: V11HostSnapshot, input: First<typeof assignOutlineV11>) =>
      apply(snapshot, (data) => assignOutlineV11(data, input)),
    setUnitProgress: (snapshot: V11HostSnapshot, input: First<typeof setUnitProgressV11>) =>
      apply(snapshot, (data) => setUnitProgressV11(data, input)),
    createSession: (snapshot: V11HostSnapshot, input: Omit<First<typeof createTeachingSessionV11>, 'today'>) =>
      apply(snapshot, (data) => createTeachingSessionV11(data, { ...input, today: todayInTaipei() })),
    editSession: (snapshot: V11HostSnapshot, input: Omit<First<typeof editTeachingSessionV11>, 'today'>) =>
      apply(snapshot, (data) => editTeachingSessionV11(data, { ...input, today: todayInTaipei() })),
    setSessionStatus: (snapshot: V11HostSnapshot, input: First<typeof setTeachingSessionStatusV11>) =>
      apply(snapshot, (data) => setTeachingSessionStatusV11(data, input)),
    relinkSession: (snapshot: V11HostSnapshot, input: First<typeof relinkTeachingSessionV11>) =>
      apply(snapshot, (data) => relinkTeachingSessionV11(data, input)),
    correctTime: (snapshot: V11HostSnapshot, input: First<typeof correctTeachingTimeV11>) =>
      apply(snapshot, (data) => correctTeachingTimeV11(data, input)),
    setManualAllocation: (snapshot: V11HostSnapshot, input: First<typeof setManualAllocationV11>) =>
      apply(snapshot, (data) => setManualAllocationV11(data, input)),
    deleteSession: (snapshot: V11HostSnapshot, input: First<typeof permanentlyDeleteTeachingSessionV11>) =>
      apply(snapshot, (data) => permanentlyDeleteTeachingSessionV11(data, input), true),
  }
}
