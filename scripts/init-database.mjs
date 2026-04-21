import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

import mysql from "mysql2/promise"

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  console.error("缺少 DATABASE_URL")
  process.exit(1)
}

const sqlPath = resolve(process.cwd(), "drizzle/0001_init.sql")
const sql = await readFile(sqlPath, "utf8")
const connection = await mysql.createConnection(databaseUrl)

try {
  await connection.query(sql)
  console.log("数据库初始化完成")
} finally {
  await connection.end()
}
