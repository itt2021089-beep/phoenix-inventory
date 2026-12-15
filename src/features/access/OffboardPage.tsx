import { CheckCircle2, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import {
  missingSummary,
  overallReturnCondition,
  returnItems,
  type ReturnLine,
} from '@/features/issue/handover'
import { ReturnItemCard } from '@/features/issue/ReturnItemCard'
import { returnLineFor } from '@/features/issue/returnLine'
import { type Holding, type PersonRow, useHoldings, usePerson } from '@/features/people/api'
import { errorMessage } from '@/lib/errors'
import { todayInColombo } from '@/lib/format'

import { useOffboard } from './api'
import { RequestFields } from './RequestFields'
import { useRequestDraft } from './useRequestDraft'
import { activeAccess } from './userForm'

/** Someone is leaving: their items, their access and their record, on one screen. */
export function OffboardPage() {
  const { id } = useParams()
  const person = usePerson(id)
  const holdings = useHoldings(id)
  // Saving refreshes both lists, so the form keeps the ones it started with.
  const [done, setDone] = useState<{ form_no: string; handover_form_no: string | null } | null>(
    null,
  )
  const p = person.data
  if (p && done) return <OffboardDone person={p} {...done} />
  if (!p || !holdings.data) {
    return (
      <>
        <PageHeader title="Offboard" />
        <QueryState
          isLoading={person.isLoading || holdings.isLoading}
          error={person.error ?? holdings.error}
        />
        {!person.isLoading && !person.error && !p && (
          <p className="text-sm text-muted-foreground">Not found.</p>
        )}
      </>
    )
  }
  if (p.status === 'left') {
    return (
      <>
        <PageHeader title={`Offboard ${p.full_name}`} />
        <p className="text-sm">
          {p.full_name} has already left.{' '}
          <Link className="underline" to={`/people/${p.id}`}>
            Go to person
          </Link>
        </p>
      </>
    )
  }
  return <OffboardForm key={p.id} person={p} held={holdings.data} onDone={setDone} />
}

function OffboardForm({
  person,
  held,
  onDone,
}: {
  person: PersonRow
  held: Holding[]
  onDone: (r: { form_no: string; handover_form_no: string | null }) => void
}) {
  const offboard = useOffboard()
  const [edits, setEdits] = useState<Record<string, ReturnLine>>({})
  const lines = held.map((h) => edits[h.id] ?? returnLineFor(h))
  const access = activeAccess(person.access)
  const [kept, setKept] = useState<number[]>([])
  const [lastDay, setLastDay] = useState(todayInColombo())
  const [dataBackedUp, setDataBackedUp] = useState('')
  const [request, setRequest] = useRequestDraft()

  const tagOf = (id: string) => held.find((h) => h.id === id)?.asset_tag ?? ''
  const accessoryName = (id: number) =>
    held.flatMap((h) => h.accessories).find((a) => a.accessory_type_id === id)?.accessory_types
      ?.name ?? '?'

  function submit(e: React.FormEvent) {
    e.preventDefault()
    offboard.mutate(
      {
        employeeId: person.id,
        lastDay,
        items: returnItems(lines),
        accessIds: access.filter((a) => !kept.includes(a.id)).map((a) => a.id),
        returned: {
          condition: overallReturnCondition(lines),
          data_backed_up: dataBackedUp || null,
          remarks: ['Leaving the company', missingSummary(lines, tagOf, accessoryName)]
            .filter(Boolean)
            .join('. '),
        },
        form: request,
      },
      { onSuccess: onDone },
    )
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={`Offboard ${person.full_name}`}
        description="Takes everything back, revokes their access and marks them as left, in one go."
      />
      <form onSubmit={submit} className="grid gap-4">
        <Card>
          <CardHeader>
            <CardTitle>1. Equipment coming back</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {held.length === 0 ? (
              <p className="text-sm text-muted-foreground">They hold nothing.</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Going to someone else instead?{' '}
                <Link className="underline" to={`/transfer?employee=${person.id}`}>
                  Transfer it first
                </Link>
                . Not found? Open the item and change its status to Lost / Stolen first.
              </p>
            )}
            {held.map((h, i) => (
              <ReturnItemCard
                key={h.id}
                item={h}
                line={lines[i]}
                onChange={(patch) => setEdits({ ...edits, [h.id]: { ...lines[i], ...patch } })}
              />
            ))}
            {held.length > 0 && (
              <Field label="Data backed up / device reset" htmlFor="data-backed-up">
                <NativeSelect
                  id="data-backed-up"
                  value={dataBackedUp}
                  onChange={(e) => setDataBackedUp(e.target.value)}
                >
                  <option value="">Not recorded</option>
                  <option value="yes">Yes</option>
                  <option value="not_needed">Not needed</option>
                </NativeSelect>
              </Field>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Access to revoke</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm">
            {access.length === 0 ? (
              <p className="text-muted-foreground">
                No access is recorded for them. Check Email, CRM and VoIP yourself.
              </p>
            ) : (
              <>
                {access.map((a) => (
                  <label key={a.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={!kept.includes(a.id)}
                      onChange={(e) =>
                        setKept(e.target.checked ? kept.filter((x) => x !== a.id) : [...kept, a.id])
                      }
                    />
                    <span className="font-medium">{a.access_types?.name}</span>
                    <span className="text-muted-foreground">{a.details}</span>
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">
                  This records it. Switch the account off in each system yourself. Untick one that
                  is still on: Home will remind you about it.
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>3. Request and approval</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <Field label="Last working day" htmlFor="last_day">
              <Input
                id="last_day"
                type="date"
                required
                max={todayInColombo()}
                value={lastDay}
                onChange={(e) => setLastDay(e.target.value)}
                className="max-w-48"
              />
            </Field>
            <RequestFields value={request} onChange={setRequest} />
          </CardContent>
        </Card>

        {offboard.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(offboard.error)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="lg" disabled={!lastDay || offboard.isPending}>
            {offboard.isPending ? 'Saving...' : 'Offboard and mark as left'}
          </Button>
          <Button type="button" size="lg" variant="outline" asChild>
            <Link to={`/people/${person.id}`}>Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  )
}

function OffboardDone({
  person,
  form_no,
  handover_form_no,
}: {
  person: PersonRow
  form_no: string
  handover_form_no: string | null
}) {
  return (
    <Card className="mx-auto max-w-xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-green-600" /> {person.full_name} is marked as left
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to={`/print/user-form/${form_no}`} target="_blank" rel="noopener">
            <Printer /> Offboarding form {form_no}
          </Link>
        </Button>
        {handover_form_no && (
          <Button variant="outline" asChild>
            <Link to={`/print/handover/${handover_form_no}`} target="_blank" rel="noopener">
              <Printer /> Handover form {handover_form_no}
            </Link>
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link to={`/people/${person.id}`}>Go to person</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
