"""What the launcher asks of the database it is about to use (scripts/preview/start.sh).

    name           the database's name, from OPENFERMENT_DATABASE_URL
    wait SECONDS   wait until it takes a connection; exit 1 and say why when it does not
    head           exit 0 when both schemas are at this version's newest migration

No answer holds the address's password.
"""
from __future__ import annotations

import asyncio
import sys
import time

import asyncpg

from openferment_core.db.engine import database_url


async def _connect() -> None:
    url = database_url()
    conn = await asyncpg.connect(host=url.host, port=url.port or 5432, user=url.username, password=url.password,
                                 database=url.database, timeout=5)
    try:
        await conn.fetchval("SELECT 1")
    finally:
        await conn.close()


def wait(seconds: float) -> int:
    url = database_url()
    where = f"the database {url.database} on {url.host}:{url.port or 5432}"
    end = time.monotonic() + seconds
    while True:
        try:
            asyncio.run(_connect())
            return 0
        except (asyncpg.InvalidPasswordError, asyncpg.InvalidAuthorizationSpecificationError):
            print(f"{where} refused its user name or password")
            return 1
        except asyncpg.InvalidCatalogNameError:
            print(f"the server on {url.host}:{url.port or 5432} answers and holds no database {url.database}")
            return 1
        except (OSError, asyncpg.PostgresError, asyncpg.InterfaceError, TimeoutError) as e:
            if time.monotonic() >= end:
                print(f"{where} did not answer ({type(e).__name__})")
                return 1
            time.sleep(0.5)


def head() -> int:
    from openferment_core import migrations

    behind = [f"{schema} is at {at or 'none'} where this version wants {newest}"
              for schema, (at, newest) in migrations.at_head().items() if at != newest]
    print("; ".join(behind) or "both schemas are at their newest")
    return 1 if behind else 0


def main(argv: list[str]) -> int:
    if argv == ["name"]:
        print(database_url().database)
        return 0
    if argv == ["head"]:
        return head()
    if len(argv) == 2 and argv[0] == "wait":
        return wait(float(argv[1]))
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
