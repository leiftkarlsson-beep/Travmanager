CREATE TABLE `tm_staff_assignments` (
	`stall` text NOT NULL,
	`staff` text NOT NULL,
	`horse` text NOT NULL,
	PRIMARY KEY(`stall`, `staff`, `horse`),
	FOREIGN KEY (`staff`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`horse`) REFERENCES `records`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `tm_staff_assignment_horse` ON `tm_staff_assignments` (`horse`);