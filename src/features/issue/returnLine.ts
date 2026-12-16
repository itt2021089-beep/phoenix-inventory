import type { Condition } from '@/lib/db'

import type { ReturnLine } from './handover'

/** A returned item starts as: same condition, every accessory back, Spare. */
export const returnLineFor = (h: {
  id: string
  condition: string
  accessories: { accessory_type_id: number }[]
}): ReturnLine => ({
  assetId: h.id,
  condition: h.condition as Condition,
  accessories: Object.fromEntries(h.accessories.map((a) => [a.accessory_type_id, true])),
  nextStatus: 'spare',
  faultDescription: '',
})
