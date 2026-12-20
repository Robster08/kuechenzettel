CREATE TABLE `meal_plan_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`date` text NOT NULL,
	`meal` text NOT NULL,
	`recipe_id` text,
	`free_text` text,
	`servings` integer,
	`leftovers_of_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `meal_plan_entry_date_idx` ON `meal_plan_entry` (`household_id`,`date`);