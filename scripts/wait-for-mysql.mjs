import mysql from "mysql2/promise"

const databaseUrl =
  process.env.DATABASE_URL || "mysql://root:password@127.0.0.1:3306/word_cards"
const timeoutMs = Number.parseInt(process.env.WAIT_FOR_MYSQL_TIMEOUT_MS || "120000", 10)
const intervalMs = Number.parseInt(process.env.WAIT_FOR_MYSQL_INTERVAL_MS || "3000", 10)
const startedAt = Date.now()

for (;;) {
  try {
    const connection = await mysql.createConnection({
      uri: databaseUrl,
      dateStrings: true,
      connectTimeout: 3000,
    })
    await connection.query("SELECT 1")
    await connection.end()
    process.stdout.write("mysql ready\n")
    process.exit(0)
  } catch (error) {
    if (Date.now() - startedAt >= timeoutMs) {
      console.error("mysql not ready in time", error)
      process.exit(1)
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs))
  }
}
