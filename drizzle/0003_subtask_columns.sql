ALTER TABLE "columns" ADD COLUMN "scope" text DEFAULT 'item' NOT NULL;--> statement-breakpoint
-- Give every board its own subtask columns: copies of its first Owner, Status and
-- Date columns, plus any task column a subtask already has a value in. Subtask
-- values are moved over to the new column ids so nothing is lost.
WITH picked AS MATERIALIZED (
  SELECT c.id AS old_id, gen_random_uuid() AS new_id, c.board_id, c.title, c.type, c.position, c.settings
  FROM "columns" c
  WHERE c.scope = 'item' AND (
    c.id IN (
      SELECT DISTINCT ON (board_id, type) id FROM "columns"
      WHERE scope = 'item' AND type IN ('person', 'status', 'date')
      ORDER BY board_id, type, position
    )
    OR EXISTS (
      SELECT 1 FROM "items" i
      WHERE i.board_id = c.board_id AND i.parent_id IS NOT NULL AND (i."values" ->> (c.id::text)) IS NOT NULL
    )
  )
), inserted AS (
  INSERT INTO "columns" (id, board_id, title, type, position, settings, scope)
  SELECT new_id, board_id, title, type, position, settings, 'subtask' FROM picked
  RETURNING id
)
UPDATE "items" i SET "values" = coalesce((
  SELECT jsonb_object_agg(p.new_id::text, kv.value)
  FROM jsonb_each(i."values") kv
  JOIN picked p ON p.old_id::text = kv.key
), '{}'::jsonb)
WHERE i.parent_id IS NOT NULL;
