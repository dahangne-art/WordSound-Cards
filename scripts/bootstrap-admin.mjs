import mysql from "mysql2/promise"

const databaseUrl = process.env.DATABASE_URL
const email = process.env.ADMIN_EMAIL

if (!databaseUrl) {
  console.error("缺少 DATABASE_URL")
  process.exit(1)
}

if (!email) {
  console.error("缺少 ADMIN_EMAIL")
  process.exit(1)
}

const sqlTimeZone = "+08:00"
const pool = await mysql.createPool({
  uri: databaseUrl,
  dateStrings: true,
  timezone: sqlTimeZone,
})

try {
  await pool.query(`SET time_zone = '${sqlTimeZone}'`)
  const [rows] = await pool.query(
    "SELECT id, email, role FROM users WHERE email = ? LIMIT 1",
    [email.trim().toLowerCase()],
  )

  const user = rows[0]
  if (!user) {
    console.error(`未找到用户：${email}`)
    process.exit(1)
  }

  await pool.query("UPDATE users SET role = 'admin' WHERE id = ?", [user.id])
  console.log(`已将 ${email} 提升为管理员`)
} finally {
  await pool.end()
}
