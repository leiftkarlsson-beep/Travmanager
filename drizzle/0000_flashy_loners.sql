CREATE TABLE `audit` (
	`id` text PRIMARY KEY NOT NULL,
	`stall` text NOT NULL,
	`actor` text NOT NULL,
	`action` text NOT NULL,
	`target` text NOT NULL,
	`created` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `members` (
	`stall` text NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`status` text NOT NULL,
	`horses` text DEFAULT '[]' NOT NULL,
	PRIMARY KEY(`stall`, `email`)
);
--> statement-breakpoint
CREATE TABLE `records` (
	`id` text PRIMARY KEY NOT NULL,
	`stall` text NOT NULL,
	`module` text NOT NULL,
	`horse` text DEFAULT '' NOT NULL,
	`payload` text NOT NULL,
	`updated` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stall_module` ON `records` (`stall`,`module`);--> statement-breakpoint
CREATE TABLE `stalls` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`owner` text NOT NULL,
	`plan` text DEFAULT 'Professional' NOT NULL,
	`created` text NOT NULL
);
