import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Pencil, Printer } from 'lucide-react'
import { Link, useParams } from 'react-router'

import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { AccessCard } from '@/features/access/AccessCard'
import { assetKeys } from '@/features/assets/api'
import { useAuth } from '@/features/auth/useAuth'
import { dashboardKeys } from '@/features/dashboard/useDashboard'
import { CONDITION_LABELS, labelOf } from '@/lib/constants'
import { errorMessage } from '@/lib/errors'
import { formatDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'

import { peopleKeys, useHoldings, usePerson } from './api'

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  if (!children) return null
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

export function PersonPage() {
  const { id } = useParams()
  const { profile } = useAuth()
  const isAdmin = profile?.role === 'admin'
  const person = usePerson(id)
  const holdings = useHoldings(id)
  const qc = useQueryClient()

  const reactivate = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('employees')
        .update({ status: 'active', left_on: null })
        .eq('id', id!)
      if (error) throw error
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all })
      void qc.invalidateQueries({ queryKey: assetKeys.all })
      void qc.invalidateQueries({ queryKey: dashboardKeys.all })
    },
  })

  const p = person.data
  if (!p) {
    return (
      <>
        <PageHeader title="Person" />
        <QueryState isLoading={person.isLoading} error={person.error} />
        {!person.isLoading && !person.error && (
          <p className="text-sm text-muted-foreground">Not found.</p>
        )}
      </>
    )
  }

  const held = holdings.data ?? []
  const hasLeft = p.status === 'left'

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link
        to="/people"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> People
      </Link>
      <PageHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {p.full_name}
            {hasLeft && <Badge variant="secondary">Left {formatDate(p.left_on)}</Badge>}
          </span>
        }
        description={[p.designation, p.department?.name].filter(Boolean).join(' · ')}
        actions={
          <>
            {/* HR and the boss may print this too (CLAUDE.md, Users and roles). */}
            <Button variant="outline" size="sm" asChild>
              <Link to={`/print/leaver/${p.id}`} target="_blank" rel="noopener">
                <Printer /> Leaver clearance sheet
              </Link>
            </Button>
            {isAdmin && (
              <Button variant="outline" size="sm" asChild>
                <Link to={`/people/${p.id}/edit`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            )}
          </>
        }
      />

      {isAdmin && (
        <div className="flex flex-wrap gap-2">
          {!hasLeft && (
            <Button asChild>
              <Link to={`/issue?employee=${p.id}`}>Issue to {p.full_name.split(' ')[0]}</Link>
            </Button>
          )}
          {held.length > 0 && (
            <>
              <Button variant="outline" asChild>
                <Link to={`/return?employee=${p.id}`}>Return items</Link>
              </Button>
              <Button variant="outline" asChild>
                <Link to={`/transfer?employee=${p.id}`}>Transfer items</Link>
              </Button>
            </>
          )}
          {!hasLeft && (
            <Button variant="outline" asChild>
              <Link to={`/people/${p.id}/offboard`}>Offboard (leaving)</Link>
            </Button>
          )}
          {hasLeft && (
            <Button
              variant="outline"
              disabled={reactivate.isPending}
              onClick={() => reactivate.mutate()}
            >
              Mark as active again
            </Button>
          )}
        </div>
      )}

      {reactivate.error && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage(reactivate.error)}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardContent>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-3">
            <Detail label="NID No.">
              <span className="font-mono">{p.nid}</span>
            </Detail>
            <Detail label="Department">{p.department?.name ?? 'None'}</Detail>
            <Detail label="Contact no.">{p.contact_no}</Detail>
            <Detail label="Joined">{formatDate(p.joined_on)}</Detail>
            <Detail label="Left">{formatDate(p.left_on)}</Detail>
          </dl>
          {p.notes && <p className="mt-3 border-t pt-3 text-sm whitespace-pre-wrap">{p.notes}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Holds {held.length ? `(${held.length})` : ''}</CardTitle>
        </CardHeader>
        <CardContent>
          <QueryState isLoading={holdings.isLoading} error={holdings.error} />
          {holdings.data && held.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing.</p>
          )}
          {held.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset Tag</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="hidden sm:table-cell">Condition</TableHead>
                  <TableHead>Accessories</TableHead>
                  <TableHead className="hidden sm:table-cell">Since</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {held.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell className="font-mono whitespace-nowrap">
                      <Link to={`/assets/${h.asset_tag}`}>{h.asset_tag}</Link>
                    </TableCell>
                    <TableCell>
                      {[h.category?.name, h.make, h.model].filter(Boolean).join(' · ')}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {labelOf(CONDITION_LABELS, h.condition)}
                    </TableCell>
                    <TableCell>
                      {h.accessories
                        .map((a) => a.accessory_types?.name)
                        .filter(Boolean)
                        .sort()
                        .join(', ')}
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      {formatDate(h.date_assigned)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AccessCard key={p.id} person={p} isAdmin={isAdmin} />
    </div>
  )
}
