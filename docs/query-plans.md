# Query plans

Output of `docker compose exec api pnpm db:explain` on the seeded database (100,000 products,
PostgreSQL 19.0). Each query ran once before the measured run, so all pages were cached.

Offset pagination has to read and sort every row it skips, so its cost grows with the page number.
The cursor starts at the right place in `products_newest_idx` and reads only the rows it returns.

| Query             | Time     | Buffers                          |
| ----------------- | -------- | -------------------------------- |
| Offset, page 4000 | 70.3 ms  | 7,159, plus 12 MB sorted on disk |
| Cursor, same rows | 0.045 ms | 28                               |
| Full-text search  | 0.36 ms  | 94                               |

Times depend on the computer. The buffer counts are the more stable comparison.

A search for a very common word, sorted by date, may use `products_newest_idx` and filter instead of
using the GIN index. The planner is right to do that: when most rows match, the first 25 are found quickly.

```
## Offset pagination, page 4000

Limit  (cost=22517.26..22517.32 rows=24 width=107) (actual time=69.523..69.528 rows=24.00 loops=1)
  Buffers: shared hit=7159, temp read=1521 written=1526
  ->  Sort  (cost=22277.32..22527.32 rows=100000 width=107) (actual time=57.806..67.330 rows=96000.00 loops=1)
        Sort Key: created_at DESC, id DESC
        Sort Method: external merge  Disk: 12168kB
        Buffers: shared hit=7159, temp read=1521 written=1526
        ->  Seq Scan on products p  (cost=0.00..8159.00 rows=100000 width=107) (actual time=0.009..20.437 rows=100000.00 loops=1)
              Buffers: shared hit=7159
Planning Time: 0.102 ms
Execution Time: 70.316 ms

## Cursor pagination, same rows

Limit  (cost=0.42..79.41 rows=25 width=139) (actual time=0.013..0.033 rows=25.00 loops=1)
  Buffers: shared hit=28
  ->  Index Scan using products_newest_idx on products p  (cost=0.42..12920.09 rows=4089 width=139) (actual time=0.012..0.031 rows=25.00 loops=1)
        Index Cond: (ROW(created_at, id) < ROW('2025-01-23 13:10:18.317+00'::timestamp with time zone, '01949348-efcd-7a51-bd2a-29392e9bba2f'::uuid))
        Index Searches: 1
        Buffers: shared hit=28
Planning Time: 0.064 ms
Execution Time: 0.045 ms

## Full-text search

Limit  (cost=332.30..332.36 rows=25 width=139) (actual time=0.336..0.339 rows=25.00 loops=1)
  Buffers: shared hit=94
  ->  Sort  (cost=332.30..332.50 rows=81 width=139) (actual time=0.336..0.337 rows=25.00 loops=1)
        Sort Key: created_at DESC, id DESC
        Sort Method: top-N heapsort  Memory: 35kB
        Buffers: shared hit=94
        ->  Bitmap Heap Scan on products p  (cost=30.44..330.01 rows=81 width=139) (actual time=0.159..0.307 rows=84.00 loops=1)
              Recheck Cond: (search @@ '''bamboo'' & ''tent'''::tsquery)
              Heap Blocks: exact=83
              Buffers: shared hit=94
              ->  Bitmap Index Scan on products_search_idx  (cost=0.00..30.42 rows=81 width=0) (actual time=0.143..0.144 rows=84.00 loops=1)
                    Index Cond: (search @@ '''bamboo'' & ''tent'''::tsquery)
                    Index Searches: 1
                    Buffers: shared hit=11
Planning:
  Buffers: shared hit=1
Planning Time: 0.103 ms
Execution Time: 0.355 ms
```
