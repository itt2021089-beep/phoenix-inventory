import { useState } from 'react'
import { Link } from 'react-router'

import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { activeOr, useAccessTypes } from '@/features/lookups/useLookups'
import { usePeople } from '@/features/people/api'
import { errorMessage } from '@/lib/errors'

import { useGrantAccess } from './api'
import { activeAccess, bulkRows } from './userForm'

/**
 * One table for access people already have: a row per person, a column per system. Filled in once,
 * after this feature arrived; new joiners get theirs on the Add person page.
 */
export function ExistingAccessPage() {
  const people = usePeople()
  const types = useAccessTypes()
  const grant = useGrantAccess()
  const [cells, setCells] = useState<Record<string, string>>({})
  const rows = bulkRows(cells)
  const columns = activeOr(types.data)

  return (
    <div>
      <PageHeader
        title="Access people already have"
        description="Type an email address, username or extension. Blank boxes are skipped. Never type a password."
      />
      <QueryState
        isLoading={people.isLoading || types.isLoading}
        error={people.error ?? types.error}
      />
      {people.data && types.data && (
        <form
          className="space-y-4"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            grant.mutate(rows, { onSuccess: () => setCells({}) })
          }}
        >
          <div className="rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  {columns.map((t) => (
                    <TableHead key={t.id}>{t.name}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {people.data
                  .filter((p) => p.status === 'active')
                  .map((p) => {
                    const live = activeAccess(p.access)
                    return (
                      <TableRow key={p.id}>
                        <TableCell className="whitespace-nowrap">{p.full_name}</TableCell>
                        {columns.map((t) => {
                          const has = live.find((a) => a.access_type_id === t.id)
                          const key = `${p.id}|${t.id}`
                          return (
                            <TableCell key={t.id} className="min-w-40">
                              {has ? (
                                <span className="text-muted-foreground">
                                  {has.details ?? 'Yes'}
                                </span>
                              ) : (
                                <Input
                                  aria-label={`${t.name} of ${p.full_name}`}
                                  value={cells[key] ?? ''}
                                  onChange={(e) => setCells({ ...cells, [key]: e.target.value })}
                                />
                              )}
                            </TableCell>
                          )
                        })}
                      </TableRow>
                    )
                  })}
              </TableBody>
            </Table>
          </div>
          {grant.error && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(grant.error)}</AlertDescription>
            </Alert>
          )}
          <div className="flex gap-2">
            <Button type="submit" disabled={!rows.length || grant.isPending}>
              {grant.isPending ? 'Saving...' : rows.length ? `Save ${rows.length}` : 'Save'}
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link to="/people">Back to people</Link>
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
