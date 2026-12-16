import { useMutation, useQuery } from '@tanstack/react-query'

import { useRefreshAll } from '@/features/issue/useHandover'
import { peopleKeys } from '@/features/people/api'
import type { Json } from '@/lib/database.types'
import { supabase } from '@/lib/supabase'

import { type EquipmentRow, equipmentWindow, type FormType, type RequestValues } from './userForm'

/** Under the people key, so whatever refreshes people refreshes their forms too. */
export const formKeys = {
  person: (id: string) => [...peopleKeys.all, 'forms', id] as const,
  form: (no: string) => [...peopleKeys.all, 'form', no] as const,
  lastRequester: [...peopleKeys.all, 'last-requester'] as const,
}

export type PersonForm = { form_no: string; form_type: FormType; form_date: string }

export function usePersonForms(employeeId: string | undefined) {
  return useQuery({
    queryKey: formKeys.person(employeeId ?? ''),
    enabled: !!employeeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_forms')
        .select('form_no, form_type, form_date')
        .eq('employee_id', employeeId!)
        .order('id', { ascending: false })
        .returns<PersonForm[]>()
      if (error) throw error
      return data ?? []
    },
  })
}

/** Who asked last time: usually the same person asks again. */
export function useLastRequester() {
  return useQuery({
    queryKey: formKeys.lastRequester,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('user_forms')
        .select('requested_by')
        .not('requested_by', 'is', null)
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (error) throw error
      return data?.requested_by ?? ''
    },
  })
}

export function useOnboard() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (a: { person: Json; access: Json; form: RequestValues | null }) => {
      const { data, error } = await supabase.rpc('onboard_employee', {
        p_person: a.person,
        p_access: a.access,
        p_form: a.form ?? undefined,
      })
      if (error) throw error
      return data as { employee_id: string; form_no: string | null }
    },
    onSuccess: refresh,
  })
}

export function useOffboard() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (a: {
      employeeId: string
      lastDay: string
      items: Json
      accessIds: number[]
      returned: Json
      form: RequestValues
    }) => {
      const { data, error } = await supabase.rpc('offboard_employee', {
        p_employee_id: a.employeeId,
        p_last_day: a.lastDay,
        p_items: a.items,
        p_access_ids: a.accessIds,
        p_return: a.returned,
        p_form: a.form,
      })
      if (error) throw error
      return data as { form_no: string; handover_form_no: string | null }
    },
    onSuccess: refresh,
  })
}

export function useGrantAccess() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (rows: Json[]) => {
      const { error } = await supabase.rpc('grant_access', { p_rows: rows })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useRevokeAccess() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (id: number) => {
      const { error } = await supabase.rpc('revoke_access', { p_access_id: id })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useSetAccessDetails() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (a: { id: number; details: string }) => {
      const { error } = await supabase.rpc('set_access_details', {
        p_access_id: a.id,
        p_details: a.details,
      })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export type UserFormData = {
  id: number
  form_no: string
  form_type: FormType
  form_date: string
  created_at: string
  employee: { full_name: string; nid: string; department: { name: string } | null } | null
  /** Access granted on this form (onboarding) or revoked on it (offboarding). */
  access: { access_type_id: number; details: string | null }[]
  equipment: EquipmentRow[]
} & { [K in keyof RequestValues]: string | null }

export function useUserForm(formNo: string | undefined) {
  return useQuery({
    queryKey: formKeys.form(formNo ?? ''),
    enabled: !!formNo,
    queryFn: async (): Promise<UserFormData | null> => {
      const { data: form, error } = await supabase
        .from('user_forms')
        .select(
          `id, form_no, form_type, form_date, created_at, employee_id, requested_by, requested_on,
           approved_by, approved_on, it_notes, notes,
           employee:employees!user_forms_employee_id_fkey ( full_name, nid,
             department:departments!employees_department_id_fkey ( name ) )`,
        )
        .eq('form_no', formNo!)
        .maybeSingle()
        .overrideTypes<
          Omit<UserFormData, 'access' | 'equipment'> & { employee_id: string },
          { merge: false }
        >()
      if (error) throw error
      if (!form) return null

      const joining = form.form_type === 'onboarding'
      const span = equipmentWindow(form.form_type, form.created_at)
      const [access, equipment] = await Promise.all([
        supabase
          .from('employee_access')
          .select('access_type_id, details')
          .eq(joining ? 'grant_form_id' : 'revoke_form_id', form.id),
        supabase
          .from('change_log')
          .select(
            `accessories,
             asset:assets!change_log_asset_id_fkey ( asset_tag, make, model,
               category:categories!assets_category_id_fkey ( name, tag_prefix ) )`,
          )
          .eq(joining ? 'to_employee_id' : 'from_employee_id', form.employee_id)
          .in('change_type', [joining ? 'issued' : 'returned', 'reassigned'])
          .gte('created_at', span.from)
          .lte('created_at', span.to)
          .order('id')
          .returns<EquipmentRow[]>(),
      ])
      if (access.error) throw access.error
      if (equipment.error) throw equipment.error
      return { ...form, access: access.data ?? [], equipment: equipment.data ?? [] }
    },
  })
}

const orNull = (v: string) => v.trim() || null

/** The request, approval and notes can be completed after the form is made. */
export function useEditUserForm() {
  const refresh = useRefreshAll()
  return useMutation({
    mutationFn: async (a: { id: number; values: RequestValues }) => {
      const { error } = await supabase
        .from('user_forms')
        .update({
          requested_by: orNull(a.values.requested_by),
          requested_on: orNull(a.values.requested_on),
          approved_by: orNull(a.values.approved_by),
          approved_on: orNull(a.values.approved_on),
          it_notes: orNull(a.values.it_notes),
          notes: orNull(a.values.notes),
        })
        .eq('id', a.id)
      if (error) throw error
    },
    onSuccess: refresh,
  })
}
