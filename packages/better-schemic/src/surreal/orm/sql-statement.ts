/** SQL statement-text primitives shared by the query logger, OTel observer and `$raw`. */

/** The first SQL verb of a statement, uppercased. */
export function firstVerb(sql: string | undefined): string | undefined {
  return /^\s*([A-Za-z]+)/u.exec(sql ?? "")?.[1]?.toUpperCase()
}

/** Strip one trailing semicolon; `undefined` when the text holds more than one statement. */
export function singleStatementBody(sql: string): string | undefined {
  const body = sql.trim().replace(/;\s*$/u, "")
  return body.includes(";") ? undefined : body
}
