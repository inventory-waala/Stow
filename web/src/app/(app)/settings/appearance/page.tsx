import { SettingsGroup, SettingsRow, SettingsSection } from "@/components/settings/section"
import { ThemeChoice } from "@/components/settings/theme-choice"

export const metadata = { title: "Appearance" }

export default function AppearancePage() {
  return (
    <SettingsSection title="Appearance" description="How Stow looks while you work in it.">
      <SettingsGroup>
        <SettingsRow label="Theme" hint="System follows your device's light or dark setting.">
          <ThemeChoice />
        </SettingsRow>
      </SettingsGroup>
      <p className="text-xs text-muted-foreground">
        Kept in this browser rather than on your account, so each device you
        sign in from keeps its own.
      </p>
    </SettingsSection>
  )
}
