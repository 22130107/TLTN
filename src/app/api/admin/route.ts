import { endpoint } from "@/lib/admin/server"
import { query } from "@/lib/admin/queries"
import { mutate } from "@/lib/admin/mutations"

export const dynamic = "force-dynamic"
export const GET = endpoint((db, _actor, url) => query(db, url))
export const POST = endpoint(mutate)
export const PATCH = endpoint(mutate)
export const DELETE = endpoint(mutate)
