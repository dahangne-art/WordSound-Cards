import "server-only"

import { readdir } from "node:fs/promises"
import { readFile } from "node:fs/promises"
import { resolve } from "node:path"

import { pool } from "./index"

type AlterClauses = {
  tableName: string
  clauses: string[]
}

let schemaInitializationPromise: Promise<void> | null = null

function splitSqlStatements(source: string) {
  return source
    .split(/;\s*\r?\n/g)
    .map((statement) => statement.trim())
    .filter(Boolean)
}

function extractAlterAddColumnClauses(statement: string): AlterClauses | null {
  const tableMatch = statement.match(/^ALTER TABLE\s+`([^`]+)`\s+([\s\S]+)$/i)
  if (!tableMatch) return null

  const [, tableName, body] = tableMatch
  const clauseMatches = body.match(
    /ADD COLUMN(?: IF NOT EXISTS)?[\s\S]*?(?=,\s*ADD COLUMN(?: IF NOT EXISTS)?|$)/gi,
  )
  if (!clauseMatches?.length) return null

  return {
    tableName,
    clauses: clauseMatches.map((clause) => clause.trim().replace(/,$/, "")),
  }
}

function extractAlterAddIndexClauses(statement: string): AlterClauses | null {
  const tableMatch = statement.match(/^ALTER TABLE\s+`([^`]+)`\s+([\s\S]+)$/i)
  if (!tableMatch) return null

  const [, tableName, body] = tableMatch
  const clauseMatches = body.match(
    /ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?[\s\S]*?(?=,\s*ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?|$)/gi,
  )
  if (!clauseMatches?.length) return null

  return {
    tableName,
    clauses: clauseMatches.map((clause) => clause.trim().replace(/,$/, "")),
  }
}

async function columnExists(tableName: string, columnName: string) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [
    columnName,
  ])
  return Array.isArray(rows) && rows.length > 0
}

async function indexExists(tableName: string, indexName: string) {
  const [rows] = await pool.query(
    `SHOW INDEX FROM \`${tableName}\` WHERE Key_name = ?`,
    [indexName],
  )
  return Array.isArray(rows) && rows.length > 0
}

async function executeAlterAddColumns(statement: string) {
  const parsed = extractAlterAddColumnClauses(statement)
  if (!parsed) {
    await pool.query(statement)
    return
  }

  for (const clause of parsed.clauses) {
    const columnMatch = clause.match(/ADD COLUMN(?: IF NOT EXISTS)?\s+`([^`]+)`/i)
    if (!columnMatch) {
      await pool.query(
        `ALTER TABLE \`${parsed.tableName}\` ${clause.replace(/\bIF NOT EXISTS\b/i, "").trim()}`,
      )
      continue
    }

    const columnName = columnMatch[1]
    if (await columnExists(parsed.tableName, columnName)) continue

    const normalizedClause = clause
      .replace(/\bIF NOT EXISTS\b/i, "")
      .replace(/\s+/g, " ")
      .trim()
    await pool.query(`ALTER TABLE \`${parsed.tableName}\` ${normalizedClause}`)
  }
}

async function executeAlterAddIndexes(statement: string) {
  const parsed = extractAlterAddIndexClauses(statement)
  if (!parsed) {
    await pool.query(statement)
    return
  }

  for (const clause of parsed.clauses) {
    const indexMatch = clause.match(
      /ADD (?:UNIQUE\s+)?(?:KEY|INDEX)(?: IF NOT EXISTS)?\s+`([^`]+)`/i,
    )
    if (!indexMatch) {
      await pool.query(
        `ALTER TABLE \`${parsed.tableName}\` ${clause.replace(/\bIF NOT EXISTS\b/i, "").trim()}`,
      )
      continue
    }

    const indexName = indexMatch[1]
    if (await indexExists(parsed.tableName, indexName)) continue

    const normalizedClause = clause
      .replace(/\bIF NOT EXISTS\b/i, "")
      .replace(/\s+/g, " ")
      .trim()
    await pool.query(`ALTER TABLE \`${parsed.tableName}\` ${normalizedClause}`)
  }
}

async function executeSchemaStatement(statement: string) {
  if (/^ALTER TABLE\s+/i.test(statement) && /\bADD COLUMN\b/i.test(statement)) {
    await executeAlterAddColumns(statement)
    return
  }

  if (
    /^ALTER TABLE\s+/i.test(statement) &&
    /\bADD (?:UNIQUE\s+)?(?:KEY|INDEX)\b/i.test(statement)
  ) {
    await executeAlterAddIndexes(statement)
    return
  }

  await pool.query(statement)
}

async function applySchemaFileDdl() {
  const drizzleDir = resolve(process.cwd(), "drizzle")
  const sqlFiles = (await readdir(drizzleDir))
    .filter((file) => file.toLowerCase().endsWith(".sql"))
    .sort((left, right) => left.localeCompare(right))

  for (const file of sqlFiles) {
    const sqlPath = resolve(drizzleDir, file)
    const sql = await readFile(sqlPath, "utf8")

    for (const statement of splitSqlStatements(sql)) {
      if (
        !/^CREATE TABLE IF NOT EXISTS\s+/i.test(statement) &&
        !/^ALTER TABLE\s+/i.test(statement)
      ) {
        continue
      }

      await executeSchemaStatement(statement)
    }
  }
}

async function getColumnType(tableName: string, columnName: string) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\` LIKE ?`, [
    columnName,
  ])
  if (!Array.isArray(rows) || rows.length === 0) return null

  const [row] = rows as Array<{ Type?: string }>
  return row?.Type?.toLowerCase() ?? null
}

async function ensureTextColumn(tableName: string, columnName: string) {
  const columnType = await getColumnType(tableName, columnName)
  if (!columnType || columnType.includes("text")) return

  await pool.query(
    `ALTER TABLE \`${tableName}\` MODIFY COLUMN \`${columnName}\` TEXT NOT NULL`,
  )
}

async function applyCompatibilitySchemaPatches() {
  await ensureTextColumn("generation_records", "topic")
  await ensureTextColumn("generation_feedback_cases", "topic")
  await ensureTextColumn("generation_feedback_events", "topic_snapshot")
}

export async function ensureDatabaseSchema() {
  if (!schemaInitializationPromise) {
    schemaInitializationPromise = (async () => {
      await applySchemaFileDdl()
      await applyCompatibilitySchemaPatches()
    })().catch((error) => {
      schemaInitializationPromise = null
      throw error
    })
  }

  await schemaInitializationPromise
}
