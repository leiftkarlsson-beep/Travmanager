CREATE TABLE `tm_free_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`user_id` text,
	`name` text NOT NULL,
	`company` text NOT NULL,
	`pack` text NOT NULL,
	`package_name` text NOT NULL,
	`horse_limit` integer NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`status` text NOT NULL,
	`invite_hash` text,
	`invite_until` text,
	`created` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tm_free_accounts_email_unique` ON `tm_free_accounts` (`email`);--> statement-breakpoint
CREATE UNIQUE INDEX `tm_free_accounts_user_id_unique` ON `tm_free_accounts` (`user_id`);