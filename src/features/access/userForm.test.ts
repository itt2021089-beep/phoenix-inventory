import { describe, expect, it } from 'vitest'

import {
  accessSummary,
  activeAccess,
  type AccessRow,
  bulkRows,
  equipmentGroups,
  equipmentWindow,
} from './userForm'

// Fake data only.
const row = (over: Partial<AccessRow>): AccessRow => ({
  id: 1,
  access_type_id: 1,
  details: 't@example.test',
  granted_on: null,
  revoked_on: null,
  access_types: { name: 'Email' },
  ...over,
})

describe('access', () => {
  const rows = [
    row({}),
    row({ id: 2, access_types: { name: 'CRM (uTip)' }, details: null }),
    row({ id: 3, revoked_on: '2026-12-01' }),
  ]
  it('lists live access by name, without revoked rows', () => {
    expect(activeAccess(rows).map((r) => r.id)).toEqual([2, 1])
    expect(activeAccess(undefined)).toEqual([])
  })
  it('sums it up for the export', () => {
    expect(accessSummary(rows)).toBe('CRM (uTip); Email: t@example.test')
  })
  it('turns the filled cells of the quick table into rows, and skips blanks', () => {
    expect(bulkRows({ 'e1|2': ' ext 101 ', 'e1|3': '  ', 'e2|1': 'a' })).toEqual([
      { employee_id: 'e1', access_type_id: 2, details: 'ext 101' },
      { employee_id: 'e2', access_type_id: 1, details: 'a' },
    ])
  })
})

describe('equipment on the form', () => {
  it('looks 14 days forward from an onboarding form and back from an offboarding one', () => {
    const at = '2026-12-15T10:00:00.123456+00:00'
    expect(equipmentWindow('onboarding', at)).toEqual({ from: at, to: '2026-12-29T10:00:00.123Z' })
    expect(equipmentWindow('offboarding', at)).toEqual({ from: '2026-12-01T10:00:00.123Z', to: at })
  })
  it('groups items into the paper form rows, once per asset', () => {
    const item = (asset_tag: string, tag_prefix: string, accessories: string[] = []) => ({
      accessories,
      asset: { asset_tag, make: 'Dell', model: null, category: { name: 'X', tag_prefix } },
    })
    const groups = equipmentGroups([
      item('PBS-LAP-002', 'LAP'),
      item('PBS-LAP-002', 'LAP', ['Charger', 'Mouse']),
      item('PBS-HST-001', 'HST'),
      item('PBS-PHN-001', 'PHN'),
    ])
    expect(groups.map((g) => g.items)).toEqual([
      ['PBS-LAP-002 Dell (with Charger, Mouse)'],
      ['PBS-HST-001 Dell'],
      ['PBS-PHN-001 Dell'],
    ])
  })
})
