CREATE TABLE `tm_track_catalogue` (
	`stall` text NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`country` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`stall`, `key`)
);
