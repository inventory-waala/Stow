"use client"

import Link from "next/link"
import { redirect } from "next/navigation"

import { preload, useResource, useResourceIf } from "@/lib/data/use-resource"
import { DataBoundary } from "@/components/data/data-boundary"
import { Panel, ServiceNotice } from "@/components/inventory/primitives"
import { Button } from "@/components/ui/button"
import { InviteSheet } from "./invite-sheet"
import { InvitesTable } from "./invites-table"
import { MembersTable } from "./members-table"
import { RolesTable } from "./roles-panel"
import { RoleSheet } from "./role-sheet"

/*
 * Browser-loaded sections of the team pages; see components/inventory/sections.tsx.
 *
 * auth-service enforces every permission; checking them here only avoids
 * offering actions that would come back 403.
 */

function usePermissions() {
  const me = useResource("me")
  const permissions = me.ok ? me.data.permissions : []
  return {
    me,
    canInvite: permissions.includes("team.invite"),
    canManage: permissions.includes("team.manage"),
  }
}

// ── /team ───────────────────────────────────────────────────────────────────

export function InviteAction() {
  const { canInvite } = usePermissions()
  const roles = useResourceIf(canInvite, "team-roles")
  if (!canInvite || !roles?.ok || !roles.data.length) return null
  return <InviteSheet roles={roles.data} />
}

export function TeamSection() {
  const { me, canInvite, canManage } = usePermissions()
  if (!me.ok) return <ServiceNotice message={me.error} />
  const user = me.data

  // Membership is what a workspace is made of, so there is no team to show
  // before there is a workspace.
  if (!user.tenant_id) {
    return (
      <Panel title="No workspace yet">
        <div className="space-y-4 px-5 pb-5">
          <p className="text-sm text-muted-foreground">
            Create a workspace and you become its owner. You can invite people
            to it after that.
          </p>
          <Button nativeButton={false} render={<Link href="/workspace/new" />}>
            Create a workspace
          </Button>
        </div>
      </Panel>
    )
  }

  // Now that permissions are known, start the requests they allow together.
  if (canManage || canInvite) preload("team-roles")
  if (canInvite) preload("team-invites")

  return (
    <>
      <DataBoundary>
        <MembersSection userId={user.id} canManage={canManage} withRoles={canManage || canInvite} />
      </DataBoundary>
      {/* Only shown to someone who can act on them; an invitation nobody can
          resend or withdraw is just a list of email addresses. */}
      {canInvite ? (
        <DataBoundary>
          <InvitesSection />
        </DataBoundary>
      ) : null}
    </>
  )
}

function MembersSection({
  userId,
  canManage,
  withRoles,
}: {
  userId: string
  canManage: boolean
  withRoles: boolean
}) {
  const members = useResource("team-members")
  const roles = useResourceIf(withRoles, "team-roles")
  if (!members.ok) return <ServiceNotice message={members.error} />
  return (
    <Panel
      title="Members"
      description={`${members.data.length} ${
        members.data.length === 1 ? "person" : "people"
      } in this workspace`}
    >
      <MembersTable
        items={members.data}
        currentUserId={userId}
        roles={roles?.ok ? roles.data : []}
        canManage={canManage}
      />
    </Panel>
  )
}

function InvitesSection() {
  const invites = useResource("team-invites")
  if (!invites.ok) return <ServiceNotice message={invites.error} />
  if (!invites.data.length) return null
  return (
    <Panel title="Pending invitations" description="Sent, not yet accepted">
      <InvitesTable items={invites.data} canInvite />
    </Panel>
  )
}

// ── /team/roles ─────────────────────────────────────────────────────────────

export function NewRoleAction() {
  const { canManage } = usePermissions()
  const catalogue = useResource("permissions")
  if (!canManage || !catalogue.ok || !catalogue.data.length) return null
  return <RoleSheet catalogue={catalogue.data} />
}

export function RolesSection() {
  const { me, canManage } = usePermissions()
  const roles = useResource("team-roles")
  const catalogue = useResource("permissions")
  if (me.ok && !me.data.tenant_id) redirect("/team")

  return (
    <>
      {/* Without the catalogue there is nothing to tick, so the editor cannot
          open -- say so instead of quietly dropping the "New role" button and
          leaving it looking as though the workspace cannot have custom roles. */}
      {!catalogue.ok ? <ServiceNotice message={catalogue.error} /> : null}

      {!roles.ok ? (
        <ServiceNotice message={roles.error} />
      ) : (
        <Panel
          title="Roles"
          description="Built-in roles come with every workspace; add your own for anything else."
        >
          <RolesTable
            roles={roles.data}
            catalogue={catalogue.ok ? catalogue.data : []}
            canManage={canManage}
          />
        </Panel>
      )}
    </>
  )
}
