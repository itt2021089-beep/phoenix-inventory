import { Field } from '@/components/Field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { usePeople } from '@/features/people/api'

import type { RequestValues } from './userForm'

/** Section 4 of the form: who asked, who approved, and the notes. */
export function RequestFields({
  value,
  onChange,
}: {
  value: RequestValues
  onChange: (v: RequestValues) => void
}) {
  const people = usePeople()
  const set = (key: keyof RequestValues) => (e: { target: { value: string } }) =>
    onChange({ ...value, [key]: e.target.value })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {/* Picked from the people list, or typed: the boss is not on it. */}
      <datalist id="people-names">
        {people.data
          ?.filter((p) => p.status === 'active')
          .map((p) => (
            <option key={p.id} value={p.full_name} />
          ))}
      </datalist>
      <Field label="Requested by" htmlFor="requested_by">
        <Input
          id="requested_by"
          list="people-names"
          autoComplete="off"
          value={value.requested_by}
          onChange={set('requested_by')}
        />
      </Field>
      <Field label="Requested on" htmlFor="requested_on">
        <Input
          id="requested_on"
          type="date"
          value={value.requested_on}
          onChange={set('requested_on')}
        />
      </Field>
      <Field label="Approved by" htmlFor="approved_by">
        <Input
          id="approved_by"
          list="people-names"
          autoComplete="off"
          value={value.approved_by}
          onChange={set('approved_by')}
        />
      </Field>
      <Field label="Approved on" htmlFor="approved_on">
        <Input
          id="approved_on"
          type="date"
          value={value.approved_on}
          onChange={set('approved_on')}
        />
      </Field>
      <Field
        label="IT admin notes"
        htmlFor="it_notes"
        className="sm:col-span-2"
        hint="Accounts created, credentials issued. Never the passwords themselves."
      >
        <Textarea id="it_notes" rows={2} value={value.it_notes} onChange={set('it_notes')} />
      </Field>
      <Field label="Additional notes" htmlFor="form_notes" className="sm:col-span-2">
        <Textarea id="form_notes" rows={2} value={value.notes} onChange={set('notes')} />
      </Field>
    </div>
  )
}
