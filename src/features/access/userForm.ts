import type { Json } from '@/lib/database.types'

/** One access someone has or had. Never holds a password (viewers can read it). */
export type AccessRow = {
  id: number
  access_type_id: number
  details: string | null
  granted_on: string | null
  revoked_on: string | null
  access_types: { name: string } | null
}

export type FormType = 'onboarding' | 'offboarding'

/** The request, approval and notes part of the form, as typed. */
export type RequestValues = {
  requested_by: string
  requested_on: string
  approved_by: string
  approved_on: string
  it_notes: string
  notes: string
}

/** Ticked access while filling in a form: access type id -> address, username or extension. */
export type AccessDraft = Record<number, string>

export const activeAccess = (rows: AccessRow[] | undefined) =>
  (rows ?? [])
    .filter((a) => a.revoked_on === null)
    .sort((a, b) => (a.access_types?.name ?? '').localeCompare(b.access_types?.name ?? ''))

/** "CRM (uTip): tperson; Email: t@example.test", for the People export. */
export const accessSummary = (rows: AccessRow[] | undefined) =>
  activeAccess(rows)
    .map((a) => [a.access_types?.name ?? '', a.details].filter(Boolean).join(': '))
    .join('; ')

export const accessItems = (draft: AccessDraft): Json =>
  Object.entries(draft).map(([id, details]) => ({ access_type_id: Number(id), details }))

/** The quick table's filled cells ("employeeId|accessTypeId" -> text) as rows to grant. */
export const bulkRows = (cells: Record<string, string>): Json[] =>
  Object.entries(cells).flatMap(([key, text]) => {
    if (!text.trim()) return []
    const [employee_id, type] = key.split('|')
    return [{ employee_id, access_type_id: Number(type), details: text.trim() }]
  })

const DAYS = 14

/**
 * The equipment on the form is read from the Change Log: what was issued in the 14 days after an
 * onboarding form was made, or came back in the 14 days up to an offboarding one.
 */
export function equipmentWindow(type: FormType, createdAt: string): { from: string; to: string } {
  const shift = (n: number) => new Date(Date.parse(createdAt) + n * 86_400_000).toISOString()
  // The form's own timestamp is used as it came: rows saved with the form share it exactly, and
  // a Date would drop its microseconds.
  return type === 'onboarding'
    ? { from: createdAt, to: shift(DAYS) }
    : { from: shift(-DAYS), to: createdAt }
}

export type EquipmentRow = {
  accessories: string[]
  asset: {
    asset_tag: string
    make: string | null
    model: string | null
    category: { name: string; tag_prefix: string } | null
  } | null
}

const COMPUTERS = ['LAP', 'DSK']
const PERIPHERALS = ['HST', 'CAM', 'MON', 'DOC', 'HDD']

/** The paper form's three hardware rows, each listing its items. Later rows win for one asset. */
export function equipmentGroups(rows: EquipmentRow[]): { label: string; items: string[] }[] {
  const groups = [
    { label: 'Laptop / Desktop', items: [] as string[] },
    { label: 'Headset / Peripherals', items: [] as string[] },
    { label: 'Other', items: [] as string[] },
  ]
  const byTag = new Map(rows.flatMap((r) => (r.asset ? [[r.asset.asset_tag, r] as const] : [])))
  for (const [tag, r] of [...byTag].sort(([a], [b]) => a.localeCompare(b))) {
    const prefix = r.asset?.category?.tag_prefix ?? ''
    const i = COMPUTERS.includes(prefix) ? 0 : PERIPHERALS.includes(prefix) ? 1 : 2
    const name =
      [r.asset?.make, r.asset?.model].filter(Boolean).join(' ') || r.asset?.category?.name
    const extras = r.accessories.length ? ` (with ${r.accessories.join(', ')})` : ''
    groups[i].items.push(`${[tag, name].filter(Boolean).join(' ')}${extras}`)
  }
  return groups
}
