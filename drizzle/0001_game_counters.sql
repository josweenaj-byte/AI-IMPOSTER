ALTER TABLE "game" ADD COLUMN "player_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game" ADD COLUMN "answered_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game" ADD COLUMN "eligible_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL;--> statement-breakpoint
ALTER TABLE "game" ADD COLUMN "eligible_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "game" ADD COLUMN "version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "game" g SET
  "player_count" = (SELECT count(*)::int FROM "player" p WHERE p."game_id" = g."id"),
  "answered_count" = (SELECT count(*)::int FROM "answer" a WHERE a."game_id" = g."id" AND a."question_id" = g."active_question_id"),
  "eligible_ids" = COALESCE((SELECT array_agg(p."id") FROM "player" p WHERE p."game_id" = g."id" AND (g."current_round" <> 4 OR p."qualified")), '{}'::uuid[]),
  "eligible_count" = (SELECT count(*)::int FROM "player" p WHERE p."game_id" = g."id" AND (g."current_round" <> 4 OR p."qualified"));--> statement-breakpoint
CREATE OR REPLACE FUNCTION "game_bump_version"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."version" := OLD."version" + 1;
  RETURN NEW;
END
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "game_bump_version" ON "game";--> statement-breakpoint
CREATE TRIGGER "game_bump_version" BEFORE UPDATE ON "game" FOR EACH ROW EXECUTE FUNCTION "game_bump_version"();
