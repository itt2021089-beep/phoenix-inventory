import { Input } from '@/components/ui/input'
import type { AccessType } from '@/lib/db'

import type { AccessDraft } from './userForm'

/** Tick a system, and a box opens for the address, username or extension. */
export function AccessTicks({
  types,
  value,
  onChange,
}: {
  types: AccessType[]
  value: AccessDraft
  onChange: (v: AccessDraft) => void
}) {
  return (
    <div className="grid gap-2">
      {types.map((t) => {
        const on = t.id in value
        return (
          <div key={t.id} className="grid items-center gap-2 sm:grid-cols-[14rem_1fr]">
            <label className="flex min-h-9 items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={on}
                onChange={(e) => {
                  const next = { ...value }
                  if (e.target.checked) next[t.id] = ''
                  else delete next[t.id]
                  onChange(next)
                }}
              />
              {t.name}
            </label>
            {on && (
              <Input
                aria-label={`${t.name} details`}
                autoComplete="off"
                autoFocus
                placeholder={
                  t.name === 'Email' ? 'Email address' : 'Username or extension (optional)'
                }
                value={value[t.id]}
                onChange={(e) => onChange({ ...value, [t.id]: e.target.value })}
              />
            )}
          </div>
        )
      })}
      <p className="text-xs text-muted-foreground">
        Never type a password here: the boss and HR can read this.
      </p>
    </div>
  )
}
