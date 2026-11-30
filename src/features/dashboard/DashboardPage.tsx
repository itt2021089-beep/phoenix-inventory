import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  PackagePlus,
  Undo2,
  UserPlus,
} from 'lucide-react'
import { useRef } from 'react'
import { Link } from 'react-router'

import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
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
import { useAuth } from '@/features/auth/useAuth'
import { formatDate, todayInColombo } from '@/lib/format'
import { cn } from '@/lib/utils'

import {
  type AttentionItem,
  attentionItems,
  type DueRow,
  dueLabel,
  type EquipmentCard,
  equipmentCards,
  sortDue,
} from './panels'
import { CategoryIcon } from './categoryIcon'
import { departmentGrid, useDashboard } from './useDashboard'

/** One of the three big numbers on a category card; it opens the matching asset list. */
function Count({
  label,
  n,
  to,
  className,
  note,
}: {
  label: string
  n: number
  to: string
  className: string
  /** A small line under the label, e.g. "5 ready · 1 at repair". */
  note?: string
}) {
  return (
    <Link
      to={to}
      className="flex flex-1 flex-col items-center rounded-lg px-2 py-2 transition-colors hover:bg-accent"
    >
      <span
        className={cn(
          'text-4xl font-bold tabular-nums sm:text-5xl',
          n === 0 && 'opacity-30',
          className,
        )}
      >
        {n}
      </span>
      <span className="mt-1 text-sm font-semibold">{label}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </Link>
  )
}

/** A category at a glance: how many are in use, ready to issue, and away for repair. */
function EquipmentCardView({ c }: { c: EquipmentCard }) {
  const list = `/assets?category=${c.id}`
  // The bar splits everything active in this category the same way as the numbers.
  const segments = [
    { n: c.inUse, cls: 'bg-blue-600 dark:bg-blue-500', label: 'In use' },
    { n: c.spare, cls: 'bg-emerald-500', label: 'Spare, ready' },
    { n: c.repair, cls: 'bg-amber-500', label: 'Spare, at repair' },
  ].filter((x) => x.n > 0)
  const barTotal = segments.reduce((sum, x) => sum + x.n, 0)

  return (
    <Card className={cn('gap-4', c.belowMin && 'border-red-300 dark:border-red-900')}>
      <CardHeader className="flex flex-row items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
          <CategoryIcon prefix={c.prefix} className="size-6" />
        </span>
        <div className="min-w-0 flex-1">
          <CardTitle className="text-xl">
            <Link to={list} className="underline-offset-4 hover:underline">
              {c.name}
            </Link>
          </CardTitle>
        </div>
        {c.belowMin && (
          <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-800 dark:bg-red-950 dark:text-red-300">
            Spares below {c.minSpares}
          </span>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex divide-x">
          <Count label="Total" n={c.total} to={list} className="text-foreground" />
          <Count
            label="In use"
            n={c.inUse}
            to={`${list}&status=in_use`}
            className="text-blue-700 dark:text-blue-400"
          />
          {/* Spare counts the ones at repair too: they are not with anyone, and come back. */}
          <Count
            label="Spare"
            n={c.spare + c.repair}
            to={`${list}&status=spare`}
            className="text-emerald-600 dark:text-emerald-400"
            note={c.repair > 0 ? `${c.spare} ready · ${c.repair} at repair` : undefined}
          />
        </div>
        {barTotal > 0 && (
          <div
            className="flex h-3 overflow-hidden rounded-full bg-muted"
            role="img"
            aria-label={segments.map((x) => `${x.label} ${x.n}`).join(', ')}
          >
            {segments.map((x) => (
              <div
                key={x.label}
                className={x.cls}
                style={{ width: `${(x.n / barTotal) * 100}%` }}
              />
            ))}
          </div>
        )}
        {c.repair > 0 && (
          <Link
            to={`${list}&status=needs_repair`}
            className="block text-sm font-medium text-amber-700 hover:underline dark:text-amber-400"
          >
            {c.repair} at repair
          </Link>
        )}
        {c.lost > 0 && (
          <Link
            to={`${list}&status=lost_stolen`}
            className="block text-sm font-medium text-red-700 hover:underline dark:text-red-400"
          >
            {c.lost} lost / stolen (not counted in the total)
          </Link>
        )}
      </CardContent>
    </Card>
  )
}

/**
 * Home: the shortcuts Sahan uses most, then one list of what needs doing, then each category
 * (total, in use, spare: the spare count includes any at repair) and each department.
 * The full reminder list is folded away at the bottom; the list at the top groups it.
 */
export function DashboardPage() {
  const { data, isLoading, error } = useDashboard()
  const { profile } = useAuth()
  const dueRef = useRef<HTMLDetailsElement>(null)

  if (!data) {
    return (
      <>
        <PageHeader title="Home" />
        <QueryState isLoading={isLoading} error={error} />
      </>
    )
  }

  const cards = equipmentCards(data.categories)
  // Shared items (no department) are left out here: a "Common" row read like a department.
  const grid = departmentGrid(data.departments.filter((r) => r.department_id !== null))
  const attention = attentionItems(data)
  // A grouped reminder opens the folded list below and scrolls to it.
  const openDue = () => {
    if (!dueRef.current) return
    dueRef.current.open = true
    dueRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Home" description={`Today is ${formatDate(todayInColombo())}.`} />

      {profile?.role === 'admin' && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <Button asChild>
            <Link to="/issue">
              <ArrowLeftRight aria-hidden />
              Issue
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/return">
              <Undo2 aria-hidden />
              Return
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/assets/new">
              <PackagePlus aria-hidden />
              Add asset
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/people/new">
              <UserPlus aria-hidden />
              New joiner
            </Link>
          </Button>
        </div>
      )}

      <AttentionPanel items={attention} onOpenDue={openDue} />

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">Equipment</h2>
          <Link to="/assets" className="text-sm text-primary hover:underline">
            All assets
          </Link>
        </div>
        {cards.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assets yet. Add them from Assets.</p>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {cards.map((c) => (
              <EquipmentCardView key={c.id} c={c} />
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold">By department</h2>
          <Link to="/assets?group=department" className="text-sm text-primary hover:underline">
            Grouped list
          </Link>
        </div>
        {grid.departments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No assets are with a department yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {grid.departments.map((d) => {
              const counts = grid.categories
                .map((name) => ({
                  name,
                  n: grid.cell(d, name),
                  prefix: cards.find((c) => c.name === name)?.prefix ?? '',
                }))
                .filter((x) => x.n > 0)
              const total = counts.reduce((sum, x) => sum + x.n, 0)
              return (
                <Link
                  key={d}
                  to={`/assets?department=${grid.idOf(d)}`}
                  className="rounded-xl border bg-card p-4 transition-colors hover:bg-accent"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-lg font-semibold">{d}</span>
                    <span className="text-2xl font-bold tabular-nums">{total}</span>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {counts.map((x) => {
                      return (
                        <li key={x.name} className="flex items-center gap-2 text-sm">
                          <CategoryIcon
                            prefix={x.prefix}
                            className="size-4 text-muted-foreground"
                          />
                          <span className="flex-1">{x.name}</span>
                          <span className="font-semibold tabular-nums">{x.n}</span>
                        </li>
                      )
                    })}
                  </ul>
                </Link>
              )
            })}
          </div>
        )}
      </section>

      <DuePanel detailsRef={dueRef} due={data.due} windowDays={data.windowDays} />
    </div>
  )
}

/** One short list of what needs doing: red first, then amber; each line opens where to act. */
function AttentionPanel({ items, onOpenDue }: { items: AttentionItem[]; onOpenDue: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-green-600" aria-hidden />
            All clear: nothing is overdue, running low or waiting on you.
          </p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-md border">
            {items.map((i) => {
              const Icon = i.tone === 'danger' ? AlertTriangle : CircleAlert
              const inner = (
                <>
                  <Icon
                    className={cn(
                      'size-4 shrink-0',
                      i.tone === 'danger'
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400',
                    )}
                    aria-hidden
                  />
                  <span className="flex-1">{i.text}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                </>
              )
              const cls = cn(
                'flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm hover:bg-accent',
                i.tone === 'danger' && 'bg-red-50/70 dark:bg-red-950/30',
              )
              return (
                <li key={i.key}>
                  {i.to === '#due-soon' ? (
                    <button type="button" className={cls} onClick={onOpenDue}>
                      {inner}
                    </button>
                  ) : (
                    <Link to={i.to} className={cls}>
                      {inner}
                    </Link>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** Every warranty ending and service due within the window, one row each; folded by default. */
function DuePanel({
  detailsRef,
  due,
  windowDays,
}: {
  detailsRef: React.Ref<HTMLDetailsElement>
  due: DueRow[]
  windowDays: number
}) {
  const rows = sortDue(due)
  return (
    <details ref={detailsRef} id="due-soon" className="group rounded-xl border bg-card">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-6 py-4 font-semibold">
        <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
        All reminders in the next {windowDays} days
        <span className="font-normal text-muted-foreground">({rows.length})</span>
      </summary>
      <div className="px-6 pb-6">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No warranty ends and no service is due in the next {windowDays} days.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                <TableHead>What</TableHead>
                <TableHead className="text-right">Date</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow
                  key={`${r.asset_id}-${r.kind}`}
                  className={cn(r.overdue && 'bg-red-50 dark:bg-red-950/40')}
                >
                  <TableCell>
                    <Link className="font-mono text-xs" to={`/assets/${r.asset_tag}`}>
                      {r.asset_tag}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {[r.category, r.make, r.model].filter(Boolean).join(' · ')}
                    </div>
                  </TableCell>
                  <TableCell
                    className={cn(r.overdue && 'font-semibold text-red-700 dark:text-red-400')}
                  >
                    {dueLabel(r)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatDate(r.due_date)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </details>
  )
}
