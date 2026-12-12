CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"device_id" text PRIMARY KEY NOT NULL,
	"subscription" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "replays" (
	"result_id" uuid PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "results" (
	"id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"game_code" text NOT NULL,
	"ended_at" timestamp with time zone NOT NULL,
	"winner" text NOT NULL,
	"reason" text NOT NULL,
	"player_count" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scores" (
	"id" serial PRIMARY KEY NOT NULL,
	"result_id" uuid NOT NULL,
	"group_id" uuid NOT NULL,
	"player_key" text NOT NULL,
	"name" text NOT NULL,
	"color" text NOT NULL,
	"avatar" text NOT NULL,
	"team" text NOT NULL,
	"points" integer NOT NULL,
	"won" boolean NOT NULL,
	"ended_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "replays" ADD CONSTRAINT "replays_result_id_results_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."results"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "results" ADD CONSTRAINT "results_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scores" ADD CONSTRAINT "scores_result_id_results_id_fk" FOREIGN KEY ("result_id") REFERENCES "public"."results"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "replays_created_idx" ON "replays" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "results_group_idx" ON "results" USING btree ("group_id","ended_at");--> statement-breakpoint
CREATE INDEX "scores_group_idx" ON "scores" USING btree ("group_id","ended_at");--> statement-breakpoint
CREATE INDEX "scores_result_idx" ON "scores" USING btree ("result_id");