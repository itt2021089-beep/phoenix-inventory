import { Pencil, Printer } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'

import { BrandMark } from '@/components/BrandMark'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { type UserFormData, useEditUserForm, useUserForm } from '@/features/access/api'
import { RequestFields } from '@/features/access/RequestFields'
import { equipmentGroups, type RequestValues } from '@/features/access/userForm'
import { useAuth } from '@/features/auth/useAuth'
import { useAccessTypes } from '@/features/lookups/useLookups'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'

import { box } from './handoverForm'

const cell = 'border border-black px-1.5 py-1 align-top'
const head = `${cell} bg-neutral-100 text-left font-semibold print:bg-neutral-100`
const label = 'text-[10px] uppercase tracking-wide text-neutral-600'

/** A4 portrait, the same four sections as the paper User Onboarding / Offboarding Request Form. */
export function UserFormPrint() {
  const { formNo } = useParams()
  const { profile } = useAuth()
  const form = useUserForm(formNo)
  const types = useAccessTypes()
  const [editing, setEditing] = useState(false)
  const f = form.data

  if (!f || !types.data) {
    return (
      <div className="p-6">
        <QueryState
          isLoading={form.isLoading || types.isLoading}
          error={form.error ?? types.error}
        />
        {!form.isLoading && !form.error && !f && <p>No form {formNo}.</p>}
      </div>
    )
  }

  const joining = f.form_type === 'onboarding'
  const onForm = new Map(f.access.map((a) => [a.access_type_id, a]))
  const systems = types.data.filter((t) => t.is_active || onForm.has(t.id))

  return (
    <div className="bg-neutral-100 print:bg-white">
      <div className="mx-auto flex max-w-[210mm] justify-end gap-2 p-3 print:hidden">
        {profile?.role === 'admin' && !editing && (
          <Button variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Edit notes and approval
          </Button>
        )}
        <Button onClick={() => window.print()}>
          <Printer /> Print or save as PDF
        </Button>
      </div>
      {editing && <EditRequest form={f} onClose={() => setEditing(false)} />}

      <article className="handover-sheet mx-auto bg-white p-[12mm] text-[12px] leading-snug text-black shadow print:p-0 print:shadow-none">
        <header className="mb-3 flex items-start justify-between border-b-2 border-black pb-2">
          <div className="flex items-center gap-3">
            <BrandMark className="size-12" />
            <div>
              <p className="text-lg font-bold tracking-wide">PHOENIX BPO SOLUTIONS</p>
              <p className="text-base font-semibold">User Onboarding / Offboarding Request Form</p>
            </div>
          </div>
          <dl className="text-right text-xs">
            <div>
              <dt className="inline font-semibold">Form No: </dt>
              <dd className="inline font-mono">{f.form_no}</dd>
            </div>
            <div>IT Department</div>
          </dl>
        </header>

        <section className="mb-4">
          <h2 className="mb-1 text-sm font-semibold">1. Request &amp; employee information</h2>
          <table className="w-full table-fixed border-collapse">
            <tbody>
              <tr>
                <td className={cell}>
                  <span className={label}>Request type</span>
                </td>
                <td className={cell} colSpan={3}>
                  {box(joining)} Onboarding (New Hire)
                  <span className="ml-6">{box(!joining)} Offboarding (Employee Exit)</span>
                </td>
              </tr>
              {[
                ['Full name', f.employee?.full_name, 'NID number', f.employee?.nid],
                [
                  'Section',
                  f.employee?.department?.name,
                  joining ? 'Start date' : 'Last working day',
                  formatDate(f.form_date),
                ],
              ].map(([l1, v1, l2, v2]) => (
                <tr key={l1}>
                  <td className={cell}>
                    <span className={label}>{l1}</span>
                  </td>
                  <td className={cell}>{v1}</td>
                  <td className={cell}>
                    <span className={label}>{l2}</span>
                  </td>
                  <td className={cell}>{v2}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="mb-4">
          <h2 className="mb-1 text-sm font-semibold">2. Access &amp; permissions</h2>
          <TickTable
            headings={[
              'System / access',
              'Grant (onboarding)',
              'Revoke (offboarding)',
              'Address / username / extension',
            ]}
            joining={joining}
            rows={systems.map((t) => ({
              name: t.name,
              ticked: onForm.has(t.id),
              details: onForm.get(t.id)?.details ?? '',
            }))}
          />
        </section>

        <section className="mb-4">
          <h2 className="mb-1 text-sm font-semibold">3. Hardware &amp; equipment</h2>
          <TickTable
            headings={['Item', 'Issued (onboarding)', 'Return (offboarding)', 'Asset # / details']}
            joining={joining}
            rows={equipmentGroups(f.equipment).map((g) => ({
              name: g.label,
              ticked: g.items.length > 0,
              details: g.items.join('\n'),
            }))}
          />
        </section>

        <section>
          <h2 className="mb-1 text-sm font-semibold">4. Approval &amp; submission</h2>
          <table className="w-full table-fixed border-collapse">
            <tbody>
              {[
                ['Requested by', f.requested_by, 'Date', formatDate(f.requested_on)],
                [
                  'Approved by (manager / IT)',
                  f.approved_by,
                  'Approval date',
                  formatDate(f.approved_on),
                ],
              ].map(([l1, v1, l2, v2]) => (
                <tr key={l1}>
                  <td className={cell}>
                    <span className={label}>{l1}</span>
                  </td>
                  <td className={cell}>{v1}</td>
                  <td className={cell}>
                    <span className={label}>{l2}</span>
                  </td>
                  <td className={cell}>{v2}</td>
                </tr>
              ))}
              {[
                ['IT admin notes', f.it_notes],
                ['Additional notes', f.notes],
              ].map(([l, v]) => (
                <tr key={l} className="h-14">
                  <td className={cell}>
                    <span className={label}>{l}</span>
                  </td>
                  <td className={`${cell} break-words whitespace-pre-wrap`} colSpan={3}>
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </article>
    </div>
  )
}

function TickTable({
  headings,
  rows,
  joining,
}: {
  headings: string[]
  rows: { name: string; ticked: boolean; details: string }[]
  joining: boolean
}) {
  return (
    <table className="w-full table-fixed border-collapse">
      <colgroup>
        <col className="w-[24%]" />
        <col className="w-[14%]" />
        <col className="w-[14%]" />
        <col />
      </colgroup>
      <thead>
        <tr>
          {headings.map((h) => (
            <th key={h} className={head}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.name}>
            <td className={cell}>{r.name}</td>
            <td className={`${cell} text-center`}>{box(joining && r.ticked)}</td>
            <td className={`${cell} text-center`}>{box(!joining && r.ticked)}</td>
            <td className={`${cell} break-words whitespace-pre-line`}>{r.details}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Screen only: the notes are often written after the accounts are made. */
function EditRequest({ form, onClose }: { form: UserFormData; onClose: () => void }) {
  const save = useEditUserForm()
  const [values, setValues] = useState<RequestValues>({
    requested_by: form.requested_by ?? '',
    requested_on: form.requested_on ?? '',
    approved_by: form.approved_by ?? '',
    approved_on: form.approved_on ?? '',
    it_notes: form.it_notes ?? '',
    notes: form.notes ?? '',
  })
  return (
    <form
      className="mx-auto mb-3 max-w-[210mm] space-y-4 border bg-white p-4 print:hidden"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate({ id: form.id, values }, { onSuccess: onClose })
      }}
    >
      <RequestFields value={values} onChange={setValues} />
      {save.error && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(save.error)}</AlertDescription>
        </Alert>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
