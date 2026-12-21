CREATE TABLE `household_profile` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`diet` text,
	`intolerances` text,
	`dislikes` text,
	`favorites` text,
	`cooking_time_weekday_min` integer,
	`cooking_time_weekend_min` integer,
	`leftovers_wanted` integer,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
