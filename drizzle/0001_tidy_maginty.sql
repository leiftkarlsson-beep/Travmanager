CREATE TABLE `tm_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`company` text DEFAULT '' NOT NULL,
	`salt` text NOT NULL,
	`hash` text NOT NULL,
	`status` text DEFAULT 'Aktiv' NOT NULL,
	`created` text NOT NULL,
	`last_login` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tm_accounts_email_unique` ON `tm_accounts` (`email`);--> statement-breakpoint
CREATE TABLE `tm_admin_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tm_attempts` (
	`user` text PRIMARY KEY NOT NULL,
	`window` integer NOT NULL,
	`count` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tm_cases` (
	`id` text PRIMARY KEY NOT NULL,
	`user` text NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`message` text NOT NULL,
	`status` text NOT NULL,
	`created` text NOT NULL,
	`note` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tm_content` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`title` text NOT NULL,
	`body` text NOT NULL,
	`image` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tm_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`user` text NOT NULL,
	`email` text NOT NULL,
	`pack` text NOT NULL,
	`name` text NOT NULL,
	`price` integer NOT NULL,
	`vat` integer NOT NULL,
	`horse_limit` integer NOT NULL,
	`days` integer NOT NULL,
	`status` text NOT NULL,
	`created` text NOT NULL,
	`paid` text,
	`starts` text,
	`expires` text,
	`provider` text,
	`provider_id` text,
	`link` text,
	`mode` text DEFAULT 'live' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tm_orders_provider_id_unique` ON `tm_orders` (`provider_id`);--> statement-breakpoint
CREATE INDEX `tm_orders_user` ON `tm_orders` (`user`);--> statement-breakpoint
CREATE TABLE `tm_outbox` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`subject` text NOT NULL,
	`body` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created` text NOT NULL,
	`sent` text,
	`provider_id` text
);
--> statement-breakpoint
CREATE TABLE `tm_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`price` integer NOT NULL,
	`horse_limit` integer NOT NULL,
	`days` integer NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tm_sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`user` text NOT NULL,
	`active` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX tm_one_pending_order ON tm_orders(user) WHERE status='pending';
