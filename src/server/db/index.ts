import "server-only"

import { createPool } from "mysql2/promise"
import { drizzle } from "drizzle-orm/mysql2"

import { env } from "@/src/server/env"
import { SQL_TIME_ZONE } from "@/src/server/utils/time"

const pool = createPool({
  uri: env.DATABASE_URL,
  connectionLimit: 10,
  dateStrings: true,
  namedPlaceholders: true,
  timezone: SQL_TIME_ZONE,
})

pool.on("connection", (connection) => {
  ;(connection as any).query(`SET time_zone = '${SQL_TIME_ZONE}'`, (error: Error | null) => {
    if (error) {
      console.error("[db] failed to set MySQL session time zone:", error)
    }
  })
})

export const db = drizzle(pool, {
  mode: "default",
})

export { pool }
