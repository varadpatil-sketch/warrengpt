from __future__ import annotations

import sqlite3
from typing import Any

from app.tools.indian_stocks import BUILTIN_INDIAN_STOCKS
from app.tools.market_data import FALLBACK_PROFILES


class StockScreenerDB:
    """In-memory SQLite SQL-based screening engine over the Indian NSE/BSE equity universe."""

    def __init__(self) -> None:
        self.conn = sqlite3.connect(":memory:", check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        cur = self.conn.cursor()
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS stocks (
                symbol TEXT PRIMARY KEY,
                ticker TEXT NOT NULL,
                company_name TEXT NOT NULL,
                sector TEXT NOT NULL,
                price REAL NOT NULL,
                market_cap_cr REAL NOT NULL,
                pe_ratio REAL NOT NULL,
                forward_pe REAL NOT NULL,
                profit_margin_pct REAL NOT NULL,
                revenue_growth_pct REAL NOT NULL
            )
            """
        )

        rows = []
        for sym, name, sector in BUILTIN_INDIAN_STOCKS:
            prof = FALLBACK_PROFILES.get(sym)
            if prof:
                price = float(prof["price"])
                mcap_cr = float(prof["market_cap"]) / 1e7
                pe = float(prof["pe_ratio"])
                fpe = float(prof["forward_pe"])
                margin = float(prof["profit_margin"]) * 100.0
                growth = float(prof["revenue_growth_yoy"]) * 100.0
            else:
                seed = sum(ord(c) for c in sym)
                price = round(450.0 + (seed % 2400), 2)
                mcap_cr = round(35000.0 + (seed % 180) * 1200.0, 1)
                pe = round(14.0 + (seed % 28), 1)
                fpe = round(pe * 0.86, 1)
                margin = round(7.5 + (seed % 18), 1)
                growth = round(6.0 + (seed % 16), 1)

            rows.append(
                (sym, f"{sym}.NS", name, sector, price, mcap_cr, pe, fpe, margin, growth)
            )

        cur.executemany(
            "INSERT OR REPLACE INTO stocks VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            rows,
        )
        self.conn.commit()

    def screen(
        self,
        sector: str | None = None,
        max_pe: float | None = None,
        min_margin_pct: float | None = None,
        min_growth_pct: float | None = None,
        limit: int = 8,
    ) -> dict[str, Any]:
        clauses = ["1=1"]
        params: list[Any] = []
        if sector:
            clauses.append("LOWER(sector) LIKE ?")
            params.append(f"%{sector.lower()}%")
        if max_pe is not None:
            clauses.append("pe_ratio <= ?")
            params.append(max_pe)
        if min_margin_pct is not None:
            clauses.append("profit_margin_pct >= ?")
            params.append(min_margin_pct)
        if min_growth_pct is not None:
            clauses.append("revenue_growth_pct >= ?")
            params.append(min_growth_pct)

        sql = (
            f"SELECT symbol, ticker, company_name, sector, price, market_cap_cr, "
            f"pe_ratio, forward_pe, profit_margin_pct, revenue_growth_pct "
            f"FROM stocks WHERE {' AND '.join(clauses)} "
            f"ORDER BY market_cap_cr DESC LIMIT ?"
        )
        params.append(limit)

        rows = [dict(r) for r in self.conn.execute(sql, params).fetchall()]
        return {
            "sql_executed": sql,
            "match_count": len(rows),
            "peers": rows,
        }


_screener = StockScreenerDB()


def get_stock_screener() -> StockScreenerDB:
    return _screener

