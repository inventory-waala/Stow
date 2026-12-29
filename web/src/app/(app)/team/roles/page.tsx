import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { NewRoleAction, RolesSection } from "@/components/team/sections"

export const metadata = { title: "Roles" }

export default function TeamRolesPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["me"], ["team-roles"], ["permissions"]]} />
      <PageHeader
        title="Roles"
        description="What each role in this workspace can do."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <NewRoleAction />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <RolesSection />
      </DataBoundary>
    </div>
  )
}
