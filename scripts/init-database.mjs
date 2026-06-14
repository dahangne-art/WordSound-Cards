import { readdir, readFile } from "node:fs/promises"
import { resolve } from "node:path"

import mysql from "mysql2/promise"

const databaseUrl = process.env.DATABASE_URL

if (!databaseUrl) {
  console.error("缺少 DATABASE_URL")
  process.exit(1)
}

const sqlTimeZone = "+08:00"
const connection = await mysql.createConnection({
  uri: databaseUrl,
  dateStrings: true,
  timezone: sqlTimeZone,
})
await connection.query(`SET time_zone = '${sqlTimeZone}'`)

function splitSqlStatements(source) {
  return source
    .split(/;\s*\r?\n/g)
    .map((statement) => statement.trim())
    .filter(Boolean)
}

function extractAlterAddColumnClauses(statement) {
  const tableMatch = statement.match(/^ALTER TABLE\s+`([^`]+)`\s+([\s\S]+)$/i)
  if (!tableMatch) return null

  const [, tableName, body] = tableMatch
  const clauseMatches = body.match(/ADD COLUMN(?: IF NOT EXISTS)?[\s\S]*?(?=,\s*ADD COLUMN(?: IF NOT EXISTS)?|$)/gi)
  if (!clauseMatches?.length) return null

  return {
    tableName,
    clauses: clauseMatches.map((clause) => clause.trim().replace(/,$/, "")),
  }
}

function extractAlterAddIndexClauses(statement) {
  const tableMatch = statement.match(/^ALTER TABLE\s+`([^`]+)`\s+([\s\S]+)$/i)
  if (!tableMatch) return null

  const [, tableName, body] = tableMatch
  const clauseMatches = body.match(/ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?[\s\S]*?(?=,\s*ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?|$)/gi)
  if (!clauseMatches?.length) return null

  return {
    tableName,
    clauses: clauseMatches.map((clause) => clause.trim().replace(/,$/, "")),
  }
}

async function columnExists(tableName, columnName) {
  const [rows] = await connection.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [
    columnName,
  ])
  return Array.isArray(rows) && rows.length > 0
}

async function indexExists(tableName, indexName) {
  const [rows] = await connection.query(`SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`, [
    indexName,
  ])
  return Array.isArray(rows) && rows.length > 0
}

async function executeAlterAddColumns(statement) {
  const parsed = extractAlterAddColumnClauses(statement)
  if (!parsed) {
    await connection.query(statement)
    return
  }

  for (const clause of parsed.clauses) {
    const columnMatch = clause.match(/ADD COLUMN(?: IF NOT EXISTS)?\s+`([^`]+)`/i)
    if (!columnMatch) {
      await connection.query(`ALTER TABLE \`${parsed.tableName}\` ${clause.replace(/IF NOT EXISTS/i, "").trim()}`)
      continue
    }

    const columnName = columnMatch[1]
    if (await columnExists(parsed.tableName, columnName)) {
      continue
    }

    const normalizedClause = clause.replace(/\bIF NOT EXISTS\b/i, "").replace(/\s+/g, " ").trim()
    await connection.query(`ALTER TABLE \`${parsed.tableName}\` ${normalizedClause}`)
  }
}

async function executeAlterAddIndexes(statement) {
  const parsed = extractAlterAddIndexClauses(statement)
  if (!parsed) {
    await connection.query(statement)
    return
  }

  for (const clause of parsed.clauses) {
    const indexMatch = clause.match(/ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?\s+`([^`]+)`/i)
    if (!indexMatch) {
      await connection.query(`ALTER TABLE \`${parsed.tableName}\` ${clause.replace(/IF NOT EXISTS/i, "").trim()}`)
      continue
    }

    const indexName = indexMatch[1]
    if (await indexExists(parsed.tableName, indexName)) {
      continue
    }

    const normalizedClause = clause.replace(/\bIF NOT EXISTS\b/i, "").replace(/\s+/g, " ").trim()
    await connection.query(`ALTER TABLE \`${parsed.tableName}\` ${normalizedClause}`)
  }
}

try {
  const drizzleDir = resolve(process.cwd(), "drizzle")
  const sqlFiles = (await readdir(drizzleDir))
    .filter((file) => file.toLowerCase().endsWith(".sql"))
    .sort((left, right) => left.localeCompare(right))

  for (const file of sqlFiles) {
    const sqlPath = resolve(drizzleDir, file)
    const sql = await readFile(sqlPath, "utf8")

    for (const statement of splitSqlStatements(sql)) {
      if (/^ALTER TABLE\s+/i.test(statement) && /\bADD COLUMN\b/i.test(statement)) {
        await executeAlterAddColumns(statement)
        continue
      }
      if (/^ALTER TABLE\s+/i.test(statement) && /\bADD (?:UNIQUE\s+)?(?:KEY|INDEX)\b/i.test(statement)) {
        await executeAlterAddIndexes(statement)
        continue
      }

      await connection.query(statement)
    }
  }

  console.log("数据库初始化完成")
} finally {
  await connection.end()
}
