CREATE TABLE `tm_field_catalogue` (
	`stall` text NOT NULL,
	`module` text NOT NULL,
	`field` text NOT NULL,
	`scope` text DEFAULT '' NOT NULL,
	`normalized` text NOT NULL,
	`value` text NOT NULL,
	`created` text NOT NULL,
	PRIMARY KEY(`stall`, `module`, `field`, `scope`, `normalized`)
);
