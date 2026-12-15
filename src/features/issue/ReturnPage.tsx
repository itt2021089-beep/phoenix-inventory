import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { type AssetListRow, useAssetList } from '@/features/assets/api'
import {
  heldCount,
  type Holding,
  type PersonRow,
  useHoldings,
  usePeople,
} from '@/features/people/api'
import { errorMessage } from '@/lib/errors'
import { todayInColombo } from '@/lib/format'

import {
  missingSummary,
  overallReturnCondition,
  type ReturnCondition,
  type ReturnLine,
  returnItems,
} from './handover'

import { HandoverDone } from './HandoverDone'
import { HandoverTabs } from './HandoverTabs'
import { PersonPicker } from './PersonPicker'
import { ReturnItemCard } from './ReturnItemCard'
import { returnLineFor } from './returnLine'
import { useReturn } from './useHandover'

const RETURN_CONDITION_LABELS: Record<ReturnCondition, string> = {
  good: 'Good',
  damaged: 'Damaged',
  items_missing: 'Items missing',
}

export function ReturnPage() {
  const [params] = useSearchParams()
  const people = usePeople()
  const assets = useAssetList()
  if (!people.data || !assets.data) {
    return (
      <div className="mx-auto max-w-2xl">
        <HandoverTabs />
        <PageHeader title="Return" />
        <QueryState
          isLoading={people.isLoading || assets.isLoading}
          error={people.error ?? assets.error}
        />
      </div>
    )
  }
  const startAsset = assets.data.find(
    (a) => a.asset_tag === params.get('asset') && a.status === 'in_use',
  )
  const startPersonId = startAsset?.assigned_employee_id ?? params.get('employee')
  return (
    <ReturnForm
      // A new start (another person or asset in the URL) gets a fresh form. The key comes from
      // the URL only: once the return is saved the asset is no longer In Use, and a key built
      // from it would reset the form and lose the "Returned" screen.
      key={`${params.get('employee')}-${params.get('asset')}`}
      people={people.data}
      startPerson={people.data.find((p) => p.id === startPersonId) ?? null}
      startAsset={startAsset}
      tickAll={params.get('all') === '1'}
    />
  )
}

function ReturnForm({
  people,
  startPerson,
  startAsset,
  tickAll,
}: {
  people: PersonRow[]
  startPerson: PersonRow | null
  startAsset: AssetListRow | undefined
  tickAll: boolean
}) {
  const ret = useReturn()
  const [person, setPerson] = useState<PersonRow | null>(startPerson)
  const holdings = useHoldings(person?.id)
  // An In Use asset with no holder (a shared printer, say) is returned on its own, without a form.
  const unheld = !startPerson && startAsset ? startAsset : undefined

  const [lines, setLines] = useState<ReturnLine[] | null>(
    unheld
      ? [
          returnLineFor({
            id: unheld.id,
            condition: unheld.condition,
            accessories: unheld.asset_accessories,
          }),
        ]
      : startAsset
        ? [
            returnLineFor({
              id: startAsset.id,
              condition: startAsset.condition,
              accessories: startAsset.asset_accessories,
            }),
          ]
        : null,
  )
  const [conditionOverride, setConditionOverride] = useState<ReturnCondition | null>(null)
  const [dataBackedUp, setDataBackedUp] = useState('')
  const [remarks, setRemarks] = useState('')
  const [date, setDate] = useState(todayInColombo())
  const [makeForm, setMakeForm] = useState(!unheld)
  const [done, setDone] = useState<{
    formNo: string | null
    tags: string[]
  } | null>(null)

  const held: Holding[] = unheld
    ? [
        {
          id: unheld.id,
          asset_tag: unheld.asset_tag,
          make: unheld.make,
          model: unheld.model,
          serial_number: unheld.serial_number,
          condition: unheld.condition,
          date_assigned: unheld.date_assigned,
          category: unheld.category,
          accessories: unheld.asset_accessories,
        },
      ]
    : (holdings.data ?? [])
  // "Return everything" (?all=1) ticks every item once their holdings arrive.
  const picked: ReturnLine[] =
    lines ?? (tickAll && holdings.data ? holdings.data.map(returnLineFor) : [])
  const byId = new Map(held.map((h) => [h.id, h]))
  const accessoryName = (id: number) =>
    held.flatMap((h) => h.accessories).find((a) => a.accessory_type_id === id)?.accessory_types
      ?.name ?? '?'
  const autoCondition = overallReturnCondition(picked)
  const returnCondition = conditionOverride ?? autoCondition
  const missing = missingSummary(picked, (id) => byId.get(id)?.asset_tag ?? '', accessoryName)

  const setLine = (assetId: string, patch: Partial<ReturnLine>) =>
    setLines(picked.map((l) => (l.assetId === assetId ? { ...l, ...patch } : l)))
  const toggle = (h: Holding, on: boolean) =>
    setLines(on ? [...picked, returnLineFor(h)] : picked.filter((l) => l.assetId !== h.id))

  function choosePerson(p: PersonRow | null) {
    setPerson(p)
    setLines([])
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!picked.length) return
    ret.mutate(
      {
        items: returnItems(picked),
        returnCondition,
        dataBackedUp,
        remarks: [remarks.trim(), missing].filter(Boolean).join('. '),
        makeForm: makeForm && !!person,
        date,
        locationId: null,
      },
      {
        onSuccess: (formNo) => {
          setDone({
            formNo,
            tags: picked.map((l) => byId.get(l.assetId)?.asset_tag ?? ''),
          })
        },
      },
    )
  }

  if (done) {
    return (
      <>
        <HandoverTabs />
        <HandoverDone
          title={person ? `Returned from ${person.full_name}` : 'Returned'}
          formNo={done.formNo}
          tags={done.tags}
          personId={person?.id}
          againLabel="Return something else"
          onAgain={() => {
            setDone(null)
            choosePerson(null)
            setRemarks('')
            setConditionOverride(null)
            ret.reset()
          }}
        />
      </>
    )
  }

  return (
    <div className="mx-auto max-w-2xl">
      <HandoverTabs />
      <PageHeader title="Return" description="Take items back to IT." />
      <form onSubmit={submit} className="grid gap-4">
        {!unheld && (
          <Card>
            <CardHeader>
              <CardTitle>1. From whom</CardTitle>
            </CardHeader>
            <CardContent>
              <PersonPicker
                id="return-person"
                label="Person"
                people={people.filter((p) => heldCount(p) > 0)}
                value={person}
                onChange={choosePerson}
                emptyText="Nobody who holds anything matches."
              />
            </CardContent>
          </Card>
        )}

        {(person || unheld) && (
          <Card>
            <CardHeader>
              <CardTitle>{unheld ? 'Item' : '2. What comes back'}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3">
              <QueryState isLoading={!unheld && holdings.isLoading} error={holdings.error} />
              {!unheld && held.length > 1 && (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setLines(held.map(returnLineFor))}
                  >
                    Tick all
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setLines([])}>
                    Clear
                  </Button>
                </div>
              )}
              {held.map((h) => {
                const l = picked.find((x) => x.assetId === h.id)
                return (
                  <ReturnItemCard
                    key={h.id}
                    item={h}
                    line={l}
                    onToggle={unheld ? undefined : (on) => toggle(h, on)}
                    onChange={(patch) => setLine(h.id, patch)}
                  />
                )
              })}
              {!unheld && holdings.data && held.length === 0 && (
                <p className="text-sm text-muted-foreground">They hold nothing.</p>
              )}
            </CardContent>
          </Card>
        )}

        {picked.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>{unheld ? 'Details' : '3. On return (IT use)'}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Condition on return"
                htmlFor="return-condition"
                hint={conditionOverride ? undefined : 'Worked out from the items above.'}
              >
                <NativeSelect
                  id="return-condition"
                  value={returnCondition}
                  onChange={(e) => setConditionOverride(e.target.value as ReturnCondition)}
                >
                  {Object.entries(RETURN_CONDITION_LABELS).map(([v, label]) => (
                    <option key={v} value={v}>
                      {label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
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
              <Field label="Date" htmlFor="return-date">
                <Input
                  id="return-date"
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </Field>
              <Field
                label="Remarks / missing items"
                htmlFor="return-remarks"
                className="sm:col-span-2"
                hint={missing || undefined}
              >
                <Textarea
                  id="return-remarks"
                  rows={2}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                />
              </Field>
              {person && (
                <label className="flex items-center gap-2 text-sm sm:col-span-2">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={makeForm}
                    onChange={(e) => setMakeForm(e.target.checked)}
                  />
                  Make a handover form (HO number) to print and sign
                </label>
              )}
            </CardContent>
          </Card>
        )}

        {ret.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(ret.error)}</AlertDescription>
          </Alert>
        )}
        <Button type="submit" size="lg" disabled={!picked.length || !date || ret.isPending}>
          {ret.isPending
            ? 'Saving...'
            : picked.length
              ? `Return ${picked.length} item${picked.length === 1 ? '' : 's'}`
              : 'Tick what comes back'}
        </Button>
      </form>
    </div>
  )
}
