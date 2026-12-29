import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { SettingsSection } from "@/components/settings/section"
import { ProfileFields } from "@/components/settings/sections"

export const metadata = { title: "Profile" }

export default function ProfilePage() {
  return (
    <SettingsSection title="Profile" description="How you appear to the rest of your team.">
      <PageData preload={[["me"]]} />
      <DataBoundary>
        <ProfileFields />
      </DataBoundary>
      <p className="text-xs text-muted-foreground">
        Name and email cannot be changed yet. Write to help@stow.app if something is wrong.
      </p>
    </SettingsSection>
  )
}
