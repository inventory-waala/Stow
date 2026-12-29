"use client"

import Link from "next/link"

import { useResource } from "@/lib/data/use-resource"
import { ServiceNotice } from "@/components/inventory/primitives"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EditWorkspaceDialog } from "./edit-workspace-dialog"
import { SettingsGroup, SettingsRow } from "./section"
import { WorkspaceProfile } from "./workspace-profile"

/*
 * Browser-loaded parts of the settings pages; see components/inventory/sections.tsx.
 */

export function ProfileFields() {
  const me = useResource("me")
  if (!me.ok) return <ServiceNotice message={me.error} />
  const user = me.data

  return (
    // Read-only until auth-service exposes a profile-update endpoint.
    <SettingsGroup>
      <SettingsRow label="Name" htmlFor="name">
        <Input id="name" value={user.name ?? ""} readOnly className="max-w-sm" />
      </SettingsRow>
      <SettingsRow label="Email" htmlFor="email" hint="Used to log in and for notifications">
        <div className="flex max-w-sm items-center gap-3">
          <Input id="email" value={user.email} readOnly className="flex-1" />
          <Badge
            variant="outline"
            className={
              user.is_email_verified
                ? "rounded-md border-transparent bg-brand-soft text-brand"
                : "rounded-md"
            }
          >
            {user.is_email_verified ? "Verified" : "Unverified"}
          </Badge>
        </div>
      </SettingsRow>
      <SettingsRow label="Status">
        <Badge variant="secondary" className="rounded-md font-mono text-xs">
          {user.status}
        </Badge>
      </SettingsRow>
    </SettingsGroup>
  )
}

export function PasswordRow() {
  const me = useResource("me")
  if (!me.ok) return <ServiceNotice message={me.error} />
  return (
    <SettingsGroup>
      <SettingsRow label="Password" hint={`A reset link goes to ${me.data.email}`}>
        <Button
          variant="outline"
          className="rounded-full"
          nativeButton={false}
          render={<Link href="/forgot-password" />}
        >
          Change password
        </Button>
      </SettingsRow>
    </SettingsGroup>
  )
}

export function WorkspaceDetails() {
  const me = useResource("me")
  const tenants = useResource("tenants")
  if (!me.ok) return <ServiceNotice message={me.error} />
  if (!tenants.ok) return <ServiceNotice message={tenants.error} />
  const user = me.data
  const tenant = tenants.data.find((t) => t.id === user.tenant_id)
  // Mirrors TENANT_ADMIN_ROLES in auth-service's tenants controller.
  const canEdit = user.roles.some((r) => r === "owner" || r === "admin")

  if (!tenant) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">You are not in a workspace yet.</p>
        <Button nativeButton={false} render={<Link href="/workspace/new" />}>
          Create a workspace
        </Button>
      </div>
    )
  }

  return (
    <WorkspaceProfile
      tenant={tenant}
      user={user}
      tenantCount={tenants.data.length}
      // The server enforces this too; withholding the button just avoids
      // offering an action that would come back 403.
      editAction={canEdit ? <EditWorkspaceDialog tenant={tenant} /> : null}
    />
  )
}
