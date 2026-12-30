CREATE TABLE `tm_horse_photos` (
	`stall` text NOT NULL,
	`horse` text NOT NULL,
	`slot` text NOT NULL,
	`object_key` text NOT NULL,
	`size` integer NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`stall`, `horse`, `slot`),
	FOREIGN KEY (`horse`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tm_horse_photos_object_key_unique` ON `tm_horse_photos` (`object_key`);--> statement-breakpoint
CREATE INDEX `tm_horse_photo_horse` ON `tm_horse_photos` (`horse`);