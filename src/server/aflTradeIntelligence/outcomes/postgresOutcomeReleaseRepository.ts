/**
 * The SQL client contract shared by the AFL outcomes repositories. The factual release registry that
 * gave this file its name is gone; the path stays because season scripts outside the repo import it.
 */
export interface AflOutcomeSqlQueryResult<Row> {
  rows: readonly Row[];
  rowCount: number | null;
}

export interface AflOutcomeSqlTransaction {
  query<Row = Record<string, unknown>>(
    sql: string,
    parameters?: readonly unknown[]
  ): Promise<AflOutcomeSqlQueryResult<Row>>;
}

export interface AflOutcomeSqlClient extends AflOutcomeSqlTransaction {
  transaction<T>(work: (transaction: AflOutcomeSqlTransaction) => Promise<T>): Promise<T>;
}
