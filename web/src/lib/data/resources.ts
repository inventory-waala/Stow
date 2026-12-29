import "server-only"

import { getCurrentUser, getMyTenants } from "@/lib/auth/session"
import {
  getCategories,
  getLocations,
  getLowStock,
  getMovements,
  getProduct,
  getProducts,
  getVariantTypes,
} from "@/lib/inventory/data"
import { getCustomers, getOrder, getOrders } from "@/lib/orders/data"
import { getPurchase, getPurchases, getSuppliers } from "@/lib/purchases/data"
import { getExpenseCategories, getExpenses } from "@/lib/expenses/data"
import {
  getPermissionCatalogue,
  getTeamInvites,
  getTeamMembers,
  getTeamRoles,
} from "@/lib/team/data"
import type { Loaded } from "./loaded"

/**
 * Every read the browser may ask for, by name, served by
 * app/api/data/[resource]/route.ts.
 *
 * The browser never talks to the Nest services itself: it asks this app, and
 * the app forwards the request with the access token from the httpOnly
 * cookie. So the token never reaches browser JavaScript and the services need
 * no CORS. Each loader is the same one the pages used to call on the server.
 */
const str = (p: URLSearchParams, key: string) => p.get(key) || undefined
const int = (p: URLSearchParams, key: string) => {
  const n = Number(p.get(key))
  return Number.isInteger(n) && n > 0 ? n : undefined
}
const id = (p: URLSearchParams) => p.get("id") ?? ""
const defined = <T extends object>(o: T) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>

async function profile() {
  const user = await getCurrentUser()
  return user
    ? ({ ok: true, data: user } as const)
    : ({ ok: false, error: "You are signed out." } as const)
}

async function tenants() {
  return { ok: true, data: await getMyTenants() } as const
}

export const resources = {
  me: () => profile(),
  tenants: () => tenants(),

  products: (p: URLSearchParams) =>
    getProducts({ q: str(p, "q"), status: str(p, "status") }),
  product: (p: URLSearchParams) => getProduct(id(p)),
  "variant-types": () => getVariantTypes(),
  locations: () => getLocations(),
  categories: () => getCategories(),
  movements: (p: URLSearchParams) =>
    getMovements(
      // Only the keys that were asked for: an explicit `limit: undefined`
      // would override the loader's default of 50.
      defined({
        product: str(p, "product"),
        variant: str(p, "variant"),
        limit: int(p, "limit"),
      })
    ),
  "low-stock": () => getLowStock(),

  customers: () => getCustomers(),
  orders: (p: URLSearchParams) =>
    getOrders({
      q: str(p, "q"),
      status: str(p, "status"),
      min_amount: str(p, "min_amount"),
      max_amount: str(p, "max_amount"),
    }),
  order: (p: URLSearchParams) => getOrder(id(p)),

  suppliers: () => getSuppliers(),
  purchases: (p: URLSearchParams) =>
    getPurchases({
      q: str(p, "q"),
      status: str(p, "status"),
      min_amount: str(p, "min_amount"),
      max_amount: str(p, "max_amount"),
    }),
  purchase: (p: URLSearchParams) => getPurchase(id(p)),

  expenses: () => getExpenses(),
  "expense-categories": () => getExpenseCategories(),

  "team-members": () => getTeamMembers(),
  "team-roles": () => getTeamRoles(),
  "team-invites": () => getTeamInvites(),
  permissions: () => getPermissionCatalogue(),
} satisfies Record<string, (params: URLSearchParams) => Promise<Loaded<unknown>>>

export type ResourceName = keyof typeof resources

/** What each resource's `data` holds, for typing the browser-side hook. */
export type ResourceData = {
  [K in ResourceName]: Awaited<ReturnType<(typeof resources)[K]>> extends Loaded<infer T>
    ? T
    : never
}

export function isResourceName(name: string): name is ResourceName {
  return Object.hasOwn(resources, name)
}
