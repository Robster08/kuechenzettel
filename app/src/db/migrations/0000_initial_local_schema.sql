CREATE TABLE `category` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `category_household_idx` ON `category` (`household_id`);--> statement-breakpoint
CREATE TABLE `item` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`name_normalized` text NOT NULL,
	`category_id` text,
	`default_location_id` text,
	`track_in_pantry` integer DEFAULT true NOT NULL,
	`auto_add_to_list` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `item_household_name_unique` ON `item` (`household_id`,`name_normalized`) WHERE deleted_at is null;--> statement-breakpoint
CREATE TABLE `outbox` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`table_name` text NOT NULL,
	`row_id` text NOT NULL,
	`fields` text NOT NULL,
	`client_time` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pantry_item` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`item_id` text NOT NULL,
	`location_id` text,
	`status` text DEFAULT 'available' NOT NULL,
	`best_before` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pantry_item_household_item_unique` ON `pantry_item` (`household_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `purchase` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`item_id` text NOT NULL,
	`purchased_at` text NOT NULL,
	`purchased_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `purchase_household_item_idx` ON `purchase` (`household_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `recipe` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`title` text NOT NULL,
	`servings` integer,
	`duration_minutes` integer,
	`notes` text,
	`tags` text DEFAULT '[]' NOT NULL,
	`photo_path` text,
	`source_url` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `recipe_household_idx` ON `recipe` (`household_id`);--> statement-breakpoint
CREATE TABLE `recipe_ingredient` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`item_id` text NOT NULL,
	`quantity` text,
	`optional` integer DEFAULT false NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `recipe_ingredient_recipe_idx` ON `recipe_ingredient` (`recipe_id`);--> statement-breakpoint
CREATE TABLE `recipe_step` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`text` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `recipe_step_recipe_idx` ON `recipe_step` (`recipe_id`);--> statement-breakpoint
CREATE TABLE `shopping_item` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`item_id` text NOT NULL,
	`state` text DEFAULT 'open' NOT NULL,
	`note` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`recipe_id` text,
	`added_by` text,
	`done_at` text,
	`done_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shopping_item_household_item_unique` ON `shopping_item` (`household_id`,`item_id`);--> statement-breakpoint
CREATE TABLE `storage_location` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`name` text NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text,
	`deleted_at` text
);
--> statement-breakpoint
CREATE INDEX `storage_location_household_idx` ON `storage_location` (`household_id`);