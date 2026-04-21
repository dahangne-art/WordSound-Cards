import "server-only"

import { createPool } from "mysql2/promise"
import { drizzle } from "drizzle-orm/mysql2"

import { env } from "@/src/server/env"

const pool = createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  namedPlaceholders: true,
})

export const db = drizzle(pool, {
  mode: "default",
})

export { pool }
