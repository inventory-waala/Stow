"use client"

import { useActionState, useEffect, useRef, useState } from "react"
import { UserPlusIcon } from "lucide-react"
import { toast } from "sonner"

import { inviteMemberAction } from "@/lib/team/actions"
import type { TeamRoleDetail } from "@/lib/team/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  FormSheet,
  FormSheetBody,
  FormSheetContent,
  FormSheetDescription,
  FormSheetFooter,
  FormSheetHeader,
  FormSheetTrigger,
} from "@/components/shared/form-sheet"
import { SelectField } from "@/components/inventory/select-field"
import { FormAlert } from "@/components/inventory/primitives"

/**
 * Sends an invitation. The role is chosen here rather than after they join,
 * so an invited person has the right access the moment they accept.
 */
export function InviteSheet({ roles }: { roles: TeamRoleDetail[] }) {
  const [open, setOpen] = useState(false)
  const [session, setSession] = useState(0)
  const [state, action, pending] = useActionState(inviteMemberAction, undefined)
  // useActionState keeps the last result, so a reopened sheet would close
  // again on a stale success. Only react to one we have not seen.
  const handled = useRef<string | undefined>(undefined)

  useEffect(() => {
    if (!state?.success || state.success === handled.current) return
    handled.current = state.success
    setOpen(false)
    toast.success(state.success)
  }, [state])

  // Default to the least privileged role, so sending without thinking about
  // it grants the least.
  const fallback = roles[roles.length - 1]?.id ?? ""

  return (
    <FormSheet
      open={open}
      onOpenChange={(next) => {
        if (next) setSession((n) => n + 1)
        setOpen(next)
      }}
    >
      <FormSheetTrigger
        render={
          <Button className="rounded-full px-4">
            <UserPlusIcon className="size-4" />
            Invite member
          </Button>
        }
      />
      <FormSheetContent width="md">
        <FormSheetHeader title="Invite someone" />

        <form key={session} action={action} className="contents">
          <FormSheetBody className="space-y-5">
            <FormSheetDescription>
              They get an email with a link that expires in 7 days. It only
              works for the address you send it to.
            </FormSheetDescription>

            <FormAlert state={state} />

          <div className="grid gap-2">
            <Label htmlFor="invite-email">Email</Label>
            <Input
              id="invite-email"
              name="email"
              type="email"
              placeholder="name@company.com"
              required
              disabled={pending}
              aria-invalid={state?.field === "email" || undefined}
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="invite-role">Role</Label>
            <SelectField
              id="invite-role"
              name="role_id"
              defaultValue={fallback}
              disabled={pending}
              options={roles.map((role) => ({
                value: role.id,
                label: role.name[0].toUpperCase() + role.name.slice(1),
              }))}
            />
          </div>

          </FormSheetBody>

          <FormSheetFooter>
            <Button type="submit" disabled={pending} className="rounded-full">
              {pending ? "Sending…" : "Send invitation"}
            </Button>
          </FormSheetFooter>
        </form>
      </FormSheetContent>
    </FormSheet>
  )
}
