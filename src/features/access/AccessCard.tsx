import { Pencil, Plus, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { activeOr, useAccessTypes } from '@/features/lookups/useLookups'
import type { PersonRow } from '@/features/people/api'
import { USER_FORM_TYPE_LABELS } from '@/lib/constants'
import { errorMessage } from '@/lib/errors'
import { formatDate, todayInColombo } from '@/lib/format'

import { useGrantAccess, usePersonForms, useRevokeAccess, useSetAccessDetails } from './api'
import { AccessTicks } from './AccessTicks'
import { type AccessDraft, activeAccess } from './userForm'

/** On a person's page: the systems they can log in to now, the ones they used to, and their forms. */
export function AccessCard({ person, isAdmin }: { person: PersonRow; isAdmin: boolean }) {
  const types = useAccessTypes()
  const forms = usePersonForms(person.id)
  const grant = useGrantAccess()
  const revoke = useRevokeAccess()
  const edit = useSetAccessDetails()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<AccessDraft>({})
  const [confirming, setConfirming] = useState<number | null>(null)
  const [editing, setEditing] = useState<{ id: number; details: string } | null>(null)

  const live = activeAccess(person.access)
  const old = person.access
    .filter((a) => a.revoked_on !== null)
    .sort((a, b) => (b.revoked_on ?? '').localeCompare(a.revoked_on ?? ''))
  const hasLeft = person.status === 'left'
  const free = activeOr(types.data).filter((t) => !live.some((a) => a.access_type_id === t.id))
  const error = grant.error ?? revoke.error ?? edit.error

  function save() {
    grant.mutate(
      Object.entries(draft).map(([id, details]) => ({
        employee_id: person.id,
        access_type_id: Number(id),
        details,
        granted_on: todayInColombo(),
      })),
      {
        onSuccess: () => {
          setAdding(false)
          setDraft({})
        },
      },
    )
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle>Access {live.length ? `(${live.length})` : ''}</CardTitle>
        {isAdmin && !hasLeft && !adding && free.length > 0 && (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Plus /> Grant access
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {hasLeft && live.length > 0 && (
          <Alert variant="destructive">
            <AlertDescription>
              {person.full_name} has left but this access is still active. Switch it off in each
              system, then press Revoke.
            </AlertDescription>
          </Alert>
        )}
        {live.length === 0 && !adding && (
          <p className="text-muted-foreground">No access recorded.</p>
        )}
        {live.length > 0 && (
          <ul className="divide-y">
            {live.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="w-40 font-medium">{a.access_types?.name}</span>
                {editing?.id === a.id ? (
                  <form
                    className="flex flex-1 gap-2"
                    onSubmit={(e) => {
                      e.preventDefault()
                      edit.mutate(editing, { onSuccess: () => setEditing(null) })
                    }}
                  >
                    <Input
                      aria-label={`${a.access_types?.name} details`}
                      autoFocus
                      value={editing.details}
                      onChange={(e) => setEditing({ ...editing, details: e.target.value })}
                    />
                    <Button size="sm" type="submit" disabled={edit.isPending}>
                      Save
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant="outline"
                      onClick={() => setEditing(null)}
                    >
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 break-words">
                      {a.details}
                      {a.granted_on && (
                        <span className="text-muted-foreground">
                          {a.details ? ' · ' : ''}since {formatDate(a.granted_on)}
                        </span>
                      )}
                    </span>
                    {isAdmin &&
                      (confirming === a.id ? (
                        <span className="flex gap-2">
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={revoke.isPending}
                            onClick={() =>
                              revoke.mutate(a.id, { onSuccess: () => setConfirming(null) })
                            }
                          >
                            Yes, revoke
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                            Cancel
                          </Button>
                        </span>
                      ) : (
                        <span className="flex gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label={`Edit ${a.access_types?.name}`}
                            onClick={() => setEditing({ id: a.id, details: a.details ?? '' })}
                          >
                            <Pencil />
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setConfirming(a.id)}>
                            Revoke
                          </Button>
                        </span>
                      ))}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        {adding && (
          <div className="space-y-3 rounded-lg border bg-muted/40 p-3">
            <AccessTicks types={free} value={draft} onChange={setDraft} />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={!Object.keys(draft).length || grant.isPending}
                onClick={save}
              >
                {grant.isPending ? 'Saving...' : 'Grant'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(error)}</AlertDescription>
          </Alert>
        )}

        {old.length > 0 && (
          <details>
            <summary className="cursor-pointer text-muted-foreground">
              Past access ({old.length})
            </summary>
            <ul className="mt-1 space-y-1 text-muted-foreground">
              {old.map((a) => (
                <li key={a.id}>
                  {[a.access_types?.name, a.details].filter(Boolean).join(': ')}, revoked{' '}
                  {formatDate(a.revoked_on)}
                </li>
              ))}
            </ul>
          </details>
        )}

        {!!forms.data?.length && (
          <div className="flex flex-wrap gap-2 border-t pt-3">
            {forms.data.map((f) => (
              <Button key={f.form_no} size="sm" variant="outline" asChild>
                <Link to={`/print/user-form/${f.form_no}`} target="_blank" rel="noopener">
                  <Printer /> {USER_FORM_TYPE_LABELS[f.form_type]} form {f.form_no}
                </Link>
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
