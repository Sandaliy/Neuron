-- The constant default preserves source order on existing Decks without rewriting their rows.
SET LOCAL statement_timeout = '5s';--> statement-breakpoint
SET LOCAL idle_in_transaction_session_timeout = '5s';--> statement-breakpoint
LOCK TABLE "decks" IN ACCESS EXCLUSIVE MODE NOWAIT;--> statement-breakpoint
ALTER TABLE "decks"
  ADD COLUMN "wave_order" text DEFAULT 'source' NOT NULL,
  ADD CONSTRAINT "decks_wave_order_known" CHECK ("decks"."wave_order" = 'source' or ("decks"."kind" = 'deck' and "decks"."wave_order" = 'rank'));--> statement-breakpoint
SET LOCAL statement_timeout = DEFAULT;
