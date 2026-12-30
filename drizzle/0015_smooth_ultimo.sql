CREATE TABLE `bangz_mail_events` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`recipient` text NOT NULL,
	`created` integer NOT NULL,
	`status` text NOT NULL,
	`provider_id` text,
	`http_status` integer
);
--> statement-breakpoint
CREATE TABLE `bangz_mail_keys` (
	`kind` text PRIMARY KEY NOT NULL,
	`ciphertext` text NOT NULL,
	`iv` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `bangz_mail_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`inbound` text NOT NULL,
	`updated` integer NOT NULL
);
