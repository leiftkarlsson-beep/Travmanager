CREATE TABLE `rd_links` (
	`stall` text NOT NULL,
	`external` text NOT NULL,
	`record` text NOT NULL,
	`horse_key` text NOT NULL,
	`category` text NOT NULL,
	`snapshot` text NOT NULL,
	`synced` text NOT NULL,
	PRIMARY KEY(`stall`, `external`)
);
--> statement-breakpoint
CREATE TABLE `rd_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`stall` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`status` text NOT NULL,
	`details` text NOT NULL,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `rd_log_stall` ON `rd_logs` (`stall`);--> statement-breakpoint
CREATE TABLE `rd_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`enabled` integer NOT NULL,
	`intervals` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `rd_stalls` (
	`stall` text PRIMARY KEY NOT NULL,
	`auto` integer NOT NULL,
	`updated` text NOT NULL
);
