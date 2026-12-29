import { PageBoundary } from "@/components/data/page-boundary"
import { PageData } from "@/components/data/page-data"
import { PasskeyRegister } from "@/components/settings/passkey-register"
import { SettingsSection } from "@/components/settings/section"
import { PasswordRow } from "@/components/settings/sections"

export const metadata = { title: "Account" }

export default function AccountPage() {
  return (
    <SettingsSection title="Account" description="How you sign in.">
      <PageData preload={[["me"]]} />
      <PageBoundary>
        <PasskeyRegister />
        <PasswordRow />
      </PageBoundary>
    </SettingsSection>
  )
}
