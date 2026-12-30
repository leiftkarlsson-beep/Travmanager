CREATE TABLE `tm_horse_pedigrees` (
	`stall` text NOT NULL,
	`horse` text NOT NULL,
	`ancestors` text NOT NULL,
	`updated` text NOT NULL,
	`actor` text NOT NULL,
	PRIMARY KEY(`stall`, `horse`),
	FOREIGN KEY (`horse`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE cascade
);
