import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PageHeader } from "@/components/layout/page-header"
import { InviteAction, TeamSection } from "@/components/team/sections"

export const metadata = { title: "Team" }

export default function TeamPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["me"], ["team-members"]]} />
      <PageHeader
        title="Team"
        description="Who can work in this workspace, and what they can do."
        action={
          <DataBoundary fallback={<StowLoader variant="inline" />}>
            <InviteAction />
          </DataBoundary>
        }
      />
      <DataBoundary>
        <TeamSection />
      </DataBoundary>
    </div>
  )
}
