import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PageHeader } from "@/components/layout/page-header"
import { InviteAction, TeamSection } from "@/components/team/sections"

export const metadata = { title: "Team" }

export default function TeamPage() {
  return (
    <div className="grid gap-6 *:min-w-0">
      <PageData preload={[["me"], ["team-members"]]} />
      <PageBoundary>
        <PageHeader
          title="Team"
          description="Who can work in this workspace, and what they can do."
          action={<InviteAction />}
        />
        <TeamSection />
      </PageBoundary>
    </div>
  )
}
