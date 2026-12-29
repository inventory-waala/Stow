import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { NewRoleAction, RolesSection } from "@/components/team/sections"

export const metadata = { title: "Roles" }

export default function TeamRolesPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["me"], ["team-roles"], ["permissions"]]} />
      <PageBoundary>
        <PageHeader
          title="Roles"
          description="What each role in this workspace can do."
          action={<NewRoleAction />}
        />
        <RolesSection />
      </PageBoundary>
    </div>
  )
}
