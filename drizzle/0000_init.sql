CREATE TABLE "admin_user" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_user_username_unique" UNIQUE("username")
);
--> statement-breakpoint
CREATE TABLE "answer" (
	"question_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"game_id" uuid NOT NULL,
	"choice" text NOT NULL,
	"answered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"response_ms" integer NOT NULL,
	"is_correct" boolean,
	"points" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "answer_question_id_player_id_pk" PRIMARY KEY("question_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "game" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"rehearsal" boolean DEFAULT false NOT NULL,
	"phase" text DEFAULT 'LOBBY' NOT NULL,
	"current_round" integer DEFAULT 1 NOT NULL,
	"active_question_id" uuid,
	"active_type" text,
	"active_prompt" text,
	"active_options" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active_correct_slot" text,
	"active_slot_images" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"question_started_at" timestamp with time zone,
	"question_ends_at" timestamp with time zone,
	"question_duration_sec" integer DEFAULT 25 NOT NULL,
	"timer_expired" boolean DEFAULT false NOT NULL,
	"auto_run" boolean DEFAULT false NOT NULL,
	"auto_next_at" timestamp with time zone,
	"auto_finish_phase" text,
	"reveal" jsonb,
	"progress" jsonb DEFAULT '{"totals":{},"completed":{}}'::jsonb NOT NULL,
	"completed_question_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"avatar" text NOT NULL,
	"score" integer DEFAULT 0 NOT NULL,
	"finale_score" integer DEFAULT 0 NOT NULL,
	"correct_count" integer DEFAULT 0 NOT NULL,
	"total_answered" integer DEFAULT 0 NOT NULL,
	"streak" integer DEFAULT 0 NOT NULL,
	"total_response_ms" integer DEFAULT 0 NOT NULL,
	"qualified" boolean DEFAULT false NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "player_presence" (
	"player_id" uuid PRIMARY KEY NOT NULL,
	"game_id" uuid NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"round" integer NOT NULL,
	"type" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"prompt" text NOT NULL,
	"explanation" text,
	"correct_answer" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "question_image" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_ai" boolean DEFAULT false NOT NULL,
	"mime" text DEFAULT 'image/webp' NOT NULL,
	"bytes" "bytea" NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"window_start" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "answer" ADD CONSTRAINT "answer_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer" ADD CONSTRAINT "answer_player_id_player_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "answer" ADD CONSTRAINT "answer_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player" ADD CONSTRAINT "player_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_presence" ADD CONSTRAINT "player_presence_player_id_player_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."player"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "player_presence" ADD CONSTRAINT "player_presence_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question" ADD CONSTRAINT "question_game_id_game_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."game"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_image" ADD CONSTRAINT "question_image_question_id_question_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "answer_game_idx" ON "answer" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "game_code_idx" ON "game" USING btree ("code");--> statement-breakpoint
CREATE UNIQUE INDEX "player_game_name_idx" ON "player" USING btree ("game_id","name_key");--> statement-breakpoint
CREATE INDEX "player_game_idx" ON "player" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "player_presence_game_idx" ON "player_presence" USING btree ("game_id");--> statement-breakpoint
CREATE INDEX "question_game_round_idx" ON "question" USING btree ("game_id","round","position");--> statement-breakpoint
CREATE INDEX "question_image_question_idx" ON "question_image" USING btree ("question_id");