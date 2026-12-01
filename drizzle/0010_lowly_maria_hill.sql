CREATE TABLE IF NOT EXISTS `salon_services` (
	`id` text PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`name` text NOT NULL,
	`group_id` text NOT NULL,
	`duration` integer,
	`description` text DEFAULT '' NOT NULL,
	`bookable` integer DEFAULT 0 NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`estimated` integer DEFAULT 0 NOT NULL,
	`consultation` integer DEFAULT 0 NOT NULL,
	`position` integer DEFAULT 0 NOT NULL
);
