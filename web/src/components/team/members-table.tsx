import type { TeamMember, TeamRoleDetail } from "@/lib/team/types"
import { cn } from "@/lib/utils"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Card, CardList, CardTop, TableWrap } from "@/components/shared/mobile"
import { EmptyRow } from "@/components/inventory/primitives"
import { MemberActions } from "@/components/team/member-actions"
import { formatDate } from "@/lib/format/date"

/**
 * Only the statuses worth interrupting the row for. An active, verified member
 * gets no badge at all -- a column reading "Active" all the way down says
 * nothing.
 */
const STATUS: Record<string, { label: string; className: string }> = {
  PENDING_VERIFICATION: {
    label: "Unverified",
    className:
      "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  },
  SUSPENDED: {
    label: "Suspended",
    className: "bg-destructive/10 text-destructive",
  },
  INACTIVE: {
    label: "Inactive",
    className: "bg-secondary text-muted-foreground",
  },
}

function initials(name: string | null, email: string) {
  const source = name?.trim() || email
  return (
    source
      .split(/[\s@.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0]!.toUpperCase())
      .join("") || "?"
  )
}

function Pill({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  return (
    <span
      className={cn(
        "inline-block rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        className
      )}
    >
      {children}
    </span>
  )
}

export function MembersTable({
  items,
  currentUserId,
  roles,
  canManage,
}: {
  items: TeamMember[]
  currentUserId: string
  /** Roles a member can be moved to; empty when the caller may not manage. */
  roles: TeamRoleDetail[]
  canManage: boolean
}) {
  if (!items.length) {
    return <EmptyRow>Nobody here yet.</EmptyRow>
  }

  const roleP = (member: TeamMember) => (
    <div className="flex flex-wrap gap-1.5">
      {member.roles.map((role) => (
        <Pill
          key={role.id}
          className={cn(
            "capitalize",
            role.name === "owner"
              ? "bg-brand-soft text-brand"
              : "bg-secondary text-muted-foreground"
          )}
        >
          {role.name}
        </Pill>
      ))}
    </div>
  )

  return (
    <>
      <CardList>
        {items.map((member) => {
          const status = STATUS[member.status]
          return (
            <Card key={member.user_id} className="space-y-2">
              <CardTop>
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar className="size-8 shrink-0 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-secondary text-xs font-medium">
                      {initials(member.name, member.email)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate font-medium">
                        {member.name?.trim() || member.email}
                      </span>
                      {member.user_id === currentUserId ? (
                        <Pill className="bg-brand-soft text-brand">You</Pill>
                      ) : null}
                      {status ? <Pill className={status.className}>{status.label}</Pill> : null}
                    </div>
                    <span className="block truncate text-xs text-muted-foreground">
                      {member.email}
                    </span>
                  </div>
                </div>
                {canManage ? (
                  <div className="-mr-2 shrink-0">
                    <MemberActions
                      member={member}
                      roles={roles}
                      isSelf={member.user_id === currentUserId}
                    />
                  </div>
                ) : null}
              </CardTop>

              <div className="flex flex-wrap items-center justify-between gap-2">
                {roleP(member)}
                <span className="text-xs text-muted-foreground">
                  Joined {formatDate(member.joined_at)}
                </span>
              </div>
            </Card>
          )
        })}
      </CardList>

      <TableWrap>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="pl-5">Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className={canManage ? "text-right" : "pr-5 text-right"}>
              Joined
            </TableHead>
            {canManage ? <TableHead className="pr-5" /> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((member) => {
            const status = STATUS[member.status]
            return (
              <TableRow key={member.user_id}>
                <TableCell className="pl-5">
                  <div className="flex items-center gap-3">
                    <Avatar className="size-8 rounded-lg">
                      <AvatarFallback className="rounded-lg bg-secondary text-xs font-medium">
                        {initials(member.name, member.email)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">
                          {member.name?.trim() || member.email}
                        </span>
                        {member.user_id === currentUserId ? (
                          <Pill className="bg-brand-soft text-brand">You</Pill>
                        ) : null}
                        {status ? (
                          <Pill className={status.className}>{status.label}</Pill>
                        ) : null}
                      </div>
                      <span className="block truncate text-xs text-muted-foreground">
                        {member.email}
                      </span>
                    </div>
                  </div>
                </TableCell>
                <TableCell>{roleP(member)}</TableCell>
                <TableCell
                  className={cn(
                    "text-right text-sm text-muted-foreground",
                    canManage ? "" : "pr-5"
                  )}
                >
                  {formatDate(member.joined_at)}
                </TableCell>
                {canManage ? (
                  <TableCell className="pr-5 text-right">
                    <MemberActions
                      member={member}
                      roles={roles}
                      isSelf={member.user_id === currentUserId}
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
      </TableWrap>
    </>
  )
}
