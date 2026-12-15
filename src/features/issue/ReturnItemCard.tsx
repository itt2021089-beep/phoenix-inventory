import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import type { Holding } from '@/features/people/api'
import { CONDITION_LABELS } from '@/lib/constants'
import type { Condition } from '@/lib/db'

import type { NextStatus, ReturnLine } from './handover'

const NEXT_STATUS_LABELS: Record<NextStatus, string> = {
  spare: 'Spare (ready to issue again)',
  under_repair: 'Under Repair',
  faulty: 'Faulty',
}

/**
 * One item coming back: its condition, where it goes next and which accessories came with it.
 * Used by Return (tick the items) and Offboard (everything comes back, so no tick box).
 */
export function ReturnItemCard({
  item: h,
  line: l,
  onToggle,
  onChange,
}: {
  item: Holding
  line: ReturnLine | undefined
  onToggle?: (on: boolean) => void
  onChange: (patch: Partial<ReturnLine>) => void
}) {
  return (
    <div className="grid gap-3 rounded-lg border p-3">
      <label className="flex items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={!!l}
          disabled={!onToggle}
          onChange={(e) => onToggle?.(e.target.checked)}
        />
        <span>
          <span className="font-mono font-medium">{h.asset_tag}</span>
          <span className="block text-sm text-muted-foreground">
            {[h.category?.name, h.make, h.model].filter(Boolean).join(' · ')}
          </span>
        </span>
      </label>
      {l && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Condition now" htmlFor={`rc-${h.id}`}>
            <NativeSelect
              id={`rc-${h.id}`}
              value={l.condition}
              onChange={(e) => onChange({ condition: e.target.value as Condition })}
            >
              {Object.entries(CONDITION_LABELS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Goes to" htmlFor={`ns-${h.id}`}>
            <NativeSelect
              id={`ns-${h.id}`}
              value={l.nextStatus}
              onChange={(e) => onChange({ nextStatus: e.target.value as NextStatus })}
            >
              {Object.entries(NEXT_STATUS_LABELS).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {h.accessories.length > 0 && (
            <fieldset className="sm:col-span-2">
              <legend className="mb-1 text-sm font-medium">Accessories</legend>
              <div className="grid gap-1">
                {h.accessories.map((a) => {
                  const back = l.accessories[a.accessory_type_id] !== false
                  return (
                    <div key={a.accessory_type_id} className="flex items-center gap-3 text-sm">
                      <span className="w-24">{a.accessory_types?.name}</span>
                      {(['returned', 'missing'] as const).map((choice) => (
                        <label key={choice} className="flex items-center gap-1">
                          <input
                            type="radio"
                            name={`acc-${h.id}-${a.accessory_type_id}`}
                            checked={choice === 'returned' ? back : !back}
                            onChange={() =>
                              onChange({
                                accessories: {
                                  ...l.accessories,
                                  [a.accessory_type_id]: choice === 'returned',
                                },
                              })
                            }
                          />
                          {choice === 'returned' ? 'Returned' : 'Missing'}
                        </label>
                      ))}
                    </div>
                  )
                })}
              </div>
            </fieldset>
          )}
          {l.nextStatus !== 'spare' && (
            <Field
              label="What's wrong"
              htmlFor={`fd-${h.id}`}
              className="sm:col-span-2"
              hint={
                l.faultDescription.trim()
                  ? 'Opens a fault (FLT-) on this asset, with the person returning it as the reporter.'
                  : 'Left blank, no fault is logged. Fill it in unless a fault is already open for this item.'
              }
            >
              <Input
                id={`fd-${h.id}`}
                value={l.faultDescription}
                onChange={(e) => onChange({ faultDescription: e.target.value })}
              />
            </Field>
          )}
        </div>
      )}
    </div>
  )
}
