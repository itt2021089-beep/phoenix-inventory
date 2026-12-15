import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router'
import { z } from 'zod'

import { Field } from '@/components/Field'
import { PageHeader } from '@/components/PageHeader'
import { QueryState } from '@/components/QueryState'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { useOnboard } from '@/features/access/api'
import { AccessTicks } from '@/features/access/AccessTicks'
import { RequestFields } from '@/features/access/RequestFields'
import { useRequestDraft } from '@/features/access/useRequestDraft'
import { type AccessDraft, accessItems } from '@/features/access/userForm'
import { activeOr, useAccessTypes, useDepartments } from '@/features/lookups/useLookups'
import { errorMessage } from '@/lib/errors'
import { todayInColombo } from '@/lib/format'
import { tidyName } from '@/lib/names'
import { nidProblem, normalizeNid } from '@/lib/nid'
import { supabase } from '@/lib/supabase'

import { peopleKeys, usePerson } from './api'

const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter their full name'),
  nid: z.string().superRefine((v, ctx) => {
    const problem = nidProblem(v)
    if (problem) ctx.addIssue({ code: 'custom', message: problem })
  }),
  department_id: z.string(),
  designation: z.string().trim(),
  contact_no: z.string().trim(),
  joined_on: z.union([z.literal(''), z.iso.date('Use a valid date')]),
  notes: z.string().trim(),
})
type Values = z.infer<typeof schema>

const EMPTY: Values = {
  full_name: '',
  nid: '',
  department_id: '',
  designation: '',
  contact_no: '',
  joined_on: '',
  notes: '',
}

const orNull = (v: string) => (v.trim() === '' ? null : v.trim())

export function PersonFormPage() {
  const { id } = useParams()
  const isNew = !id
  const navigate = useNavigate()
  const qc = useQueryClient()
  const person = usePerson(id)
  const departments = useDepartments()

  const { register, handleSubmit, reset, control, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    // A new joiner is usually added on their first day.
    defaultValues: isNew ? { ...EMPTY, joined_on: todayInColombo() } : EMPTY,
  })
  // Where to go after saving a new person: their page, or straight to issuing their devices.
  const after = useRef<'page' | 'issue'>('page')
  const accessTypes = useAccessTypes()
  const onboard = useOnboard()
  const [access, setAccess] = useState<AccessDraft>({})
  const [makeForm, setMakeForm] = useState(true)
  const [request, setRequest] = useRequestDraft()
  const { errors, isDirty } = formState
  const typedNid = useWatch({ control, name: 'nid' })
  const normalized = normalizeNid(typedNid ?? '')

  useEffect(() => {
    const p = person.data
    if (!p) return
    reset({
      full_name: p.full_name,
      nid: p.nid,
      department_id: p.department_id ? String(p.department_id) : '',
      designation: p.designation ?? '',
      contact_no: p.contact_no ?? '',
      joined_on: p.joined_on ?? '',
      notes: p.notes ?? '',
    })
  }, [person.data, reset])

  const save = useMutation({
    mutationFn: async (v: Values) => {
      const row = {
        full_name: tidyName(v.full_name),
        nid: normalizeNid(v.nid),
        department_id: v.department_id ? Number(v.department_id) : null,
        designation: orNull(v.designation),
        contact_no: orNull(v.contact_no),
        joined_on: orNull(v.joined_on),
        notes: orNull(v.notes),
      }
      if (isNew) {
        const made = await onboard.mutateAsync({
          person: row,
          access: accessItems(access),
          form: makeForm ? request : null,
        })
        return { id: made.employee_id, formNo: made.form_no }
      }
      const { error } = await supabase.from('employees').update(row).eq('id', id!)
      if (error) throw error
      return { id: id!, formNo: null }
    },
    onSuccess: ({ id: savedId, formNo }) => {
      void qc.invalidateQueries({ queryKey: peopleKeys.all })
      navigate(
        isNew && after.current === 'issue'
          ? `/issue?employee=${savedId}&joiner=1${formNo ? `&form=${formNo}` : ''}`
          : `/people/${savedId}`,
      )
    },
  })

  if (!isNew && !person.data) {
    return (
      <>
        <PageHeader title="Edit person" />
        <QueryState isLoading={person.isLoading} error={person.error} />
      </>
    )
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={isNew ? 'Add person' : `Edit ${person.data?.full_name}`}
        description="Their department is also the department of everything they hold."
      />
      <form onSubmit={handleSubmit((v) => save.mutate(v))} className="grid gap-4" noValidate>
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Full name" htmlFor="full_name" error={errors.full_name?.message}>
              <Input id="full_name" autoComplete="off" {...register('full_name')} />
            </Field>
            <Field
              label="NID No."
              htmlFor="nid"
              error={errors.nid?.message}
              hint={
                normalized && normalized !== typedNid?.trim()
                  ? `Saved as ${normalized}`
                  : '12 digits, or 9 digits + V. "NIC" and spaces are removed.'
              }
            >
              <Input id="nid" autoComplete="off" className="font-mono" {...register('nid')} />
            </Field>
            <Field label="Department" htmlFor="department_id">
              <NativeSelect id="department_id" {...register('department_id')}>
                <option value="">None</option>
                {activeOr(departments.data, person.data?.department_id).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Designation" htmlFor="designation">
              <Input id="designation" {...register('designation')} />
            </Field>
            <Field label="Contact no." htmlFor="contact_no">
              <Input id="contact_no" type="tel" {...register('contact_no')} />
            </Field>
            <Field label="Joined on" htmlFor="joined_on" error={errors.joined_on?.message}>
              <Input id="joined_on" type="date" {...register('joined_on')} />
            </Field>
            <Field label="Notes" htmlFor="notes" className="sm:col-span-2">
              <Textarea id="notes" rows={2} {...register('notes')} />
            </Field>
          </CardContent>
        </Card>
        {isNew && (
          <>
            <Card>
              <CardHeader>
                <CardTitle>Access to give them</CardTitle>
              </CardHeader>
              <CardContent>
                <AccessTicks
                  types={activeOr(accessTypes.data)}
                  value={access}
                  onChange={setAccess}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Request and approval</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-4">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4"
                    checked={makeForm}
                    onChange={(e) => setMakeForm(e.target.checked)}
                  />
                  Make an onboarding form (UOF number)
                </label>
                {makeForm && <RequestFields value={request} onChange={setRequest} />}
              </CardContent>
            </Card>
          </>
        )}
        {save.error && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage(save.error)}</AlertDescription>
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          {isNew && (
            <Button
              type="submit"
              disabled={save.isPending}
              onClick={() => (after.current = 'issue')}
            >
              {save.isPending ? 'Saving...' : 'Save and issue devices'}
            </Button>
          )}
          <Button
            type="submit"
            variant={isNew ? 'outline' : 'default'}
            disabled={(!isNew && !isDirty) || save.isPending}
            onClick={() => (after.current = 'page')}
          >
            {save.isPending ? 'Saving...' : isNew ? 'Save only' : 'Save'}
          </Button>
          <Button type="button" variant="outline" asChild>
            <Link to={isNew ? '/people' : `/people/${id}`}>Cancel</Link>
          </Button>
        </div>
      </form>
    </div>
  )
}
