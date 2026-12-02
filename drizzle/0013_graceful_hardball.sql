CREATE TABLE IF NOT EXISTS `salon_visits` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`client_id` text NOT NULL,
	`booking_id` text,
	`date` text NOT NULL,
	`service` text NOT NULL,
	`stylist` text DEFAULT '' NOT NULL,
	`formula` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`result` text DEFAULT '' NOT NULL,
	`recommendations` text DEFAULT '' NOT NULL,
	`materials_json` text DEFAULT '[]' NOT NULL,
	FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `salon_visits_booking_id_unique` ON `salon_visits` (`booking_id`);