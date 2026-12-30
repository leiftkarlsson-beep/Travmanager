CREATE TABLE `tm_task_catalogue` (
	`stall` text NOT NULL,
	`normalized` text NOT NULL,
	`name` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`stall`, `normalized`)
);
