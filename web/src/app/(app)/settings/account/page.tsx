import { DataBoundary } from "@/components/data/data-boundary"
import { PageData } from "@/components/data/page-data"
import { StowLoader } from "@/components/brand/stow-loader"
import { PasskeyRegister } from "@/components/settings/passkey-register"
import { SettingsSection } from "@/components/settings/section"
import { PasswordRow } from "@/components/settings/sections"

export const metadata = { title: "Account" }

export default function AccountPage() {
  return (
    <SettingsSection title="Account" description="How you sign in.">
      <PageData preload={[["me"]]} />
      <PasskeyRegister />
      <DataBoundary fallback={<StowLoader variant="inline" />}>
        <PasswordRow />
      </DataBoundary>
    </SettingsSection>
  )
}
