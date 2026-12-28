CREATE TABLE `receipt` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`purchased_at` text NOT NULL,
	`total_cents` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
ALTER TABLE `purchase` ADD `price_cents` integer;--> statement-breakpoint
ALTER TABLE `purchase` ADD `receipt_id` text;