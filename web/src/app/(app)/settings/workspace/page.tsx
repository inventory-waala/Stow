import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { SettingsSection } from "@/components/settings/section"
import { WorkspaceDetails } from "@/components/settings/sections"

export const metadata = { title: "Workspace" }

export default function WorkspacePage() {
  return (
    <SettingsSection
      title="Workspace"
      description="The company workspace you are currently working in."
    >
      <PageData preload={[["me"], ["tenants"]]} />
      <PageBoundary>
        <WorkspaceDetails />
      </PageBoundary>
    </SettingsSection>
  )
}
