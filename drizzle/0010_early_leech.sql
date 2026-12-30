CREATE TABLE `tm_owner_invites` (
	`stall` text NOT NULL,
	`email` text NOT NULL,
	`hash` text NOT NULL,
	`expires` text NOT NULL,
	PRIMARY KEY(`stall`, `email`)
);
--> statement-breakpoint
CREATE TABLE `tm_owner_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`stall` text NOT NULL,
	`horse` text NOT NULL,
	`author` text NOT NULL,
	`author_name` text NOT NULL,
	`category` text NOT NULL,
	`body` text NOT NULL,
	`status` text NOT NULL,
	`created` text NOT NULL,
	`updated` text NOT NULL,
	`published` text,
	`related` text DEFAULT '' NOT NULL,
	`audio_key` text,
	`audio_type` text,
	`audio_size` integer DEFAULT 0 NOT NULL,
	`video_key` text,
	`video_type` text,
	`video_size` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`horse`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `tm_owner_msg_stall` ON `tm_owner_messages` (`stall`,`horse`);--> statement-breakpoint
CREATE TABLE `tm_owner_questions` (
	`id` text PRIMARY KEY NOT NULL,
	`message` text NOT NULL,
	`email` text NOT NULL,
	`body` text NOT NULL,
	`answer` text DEFAULT '' NOT NULL,
	`created` text NOT NULL,
	FOREIGN KEY (`message`) REFERENCES `tm_owner_messages`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `tm_owner_q_msg` ON `tm_owner_questions` (`message`);--> statement-breakpoint
CREATE TABLE `tm_owner_reads` (
	`message` text NOT NULL,
	`email` text NOT NULL,
	`seen` text NOT NULL,
	PRIMARY KEY(`message`, `email`),
	FOREIGN KEY (`message`) REFERENCES `tm_owner_messages`(`id`) ON UPDATE no action ON DELETE cascade
);
