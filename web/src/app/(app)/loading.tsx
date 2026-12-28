import { StowLoader } from "@/components/brand/stow-loader"

/**
 * Covers every app route that has no nearer boundary. The sidebar and header
 * come from the layout and stay put; only the content area waits.
 */
export default function Loading() {
  return <StowLoader />
}
