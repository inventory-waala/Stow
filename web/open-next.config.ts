import { defineCloudflareConfig } from "@opennextjs/cloudflare"

// No incremental cache yet: every page reads live data per request. Add the
// R2 cache (https://opennext.js.org/cloudflare/caching) if you start using ISR.
export default defineCloudflareConfig({})
