CREATE TABLE IF NOT EXISTS `shop_customers` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`first_name` text NOT NULL,
	`last_name` text DEFAULT '' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`email` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`payment_method` text NOT NULL,
	`document_number` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_images` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`object_key` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`created_at` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `shop_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_images_object_key_unique` ON `shop_images` (`object_key`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_incomes` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`description` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`payment_method` text NOT NULL,
	`document_number` text DEFAULT '' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`customer_id` text,
	FOREIGN KEY (`customer_id`) REFERENCES `shop_customers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_order_lines` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`size` text DEFAULT '' NOT NULL,
	`quantity` integer NOT NULL,
	`price_cents` integer,
	FOREIGN KEY (`order_id`) REFERENCES `shop_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `shop_products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`reference` text NOT NULL,
	`request_key` text NOT NULL,
	`customer_id` text NOT NULL,
	`status` text DEFAULT 'requested' NOT NULL,
	`delivery` text NOT NULL,
	`address` text DEFAULT '' NOT NULL,
	`postal_code` text DEFAULT '' NOT NULL,
	`city` text DEFAULT '' NOT NULL,
	`country` text DEFAULT 'ES' NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`subtotal_cents` integer,
	`shipping_cents` integer,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`payment_provider` text,
	`payment_reference` text,
	`income_id` text,
	FOREIGN KEY (`customer_id`) REFERENCES `shop_customers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`income_id`) REFERENCES `shop_incomes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_orders_reference_unique` ON `shop_orders` (`reference`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_orders_request_key_unique` ON `shop_orders` (`request_key`);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_orders_income_id_unique` ON `shop_orders` (`income_id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_orders_created` ON `shop_orders` (`created_at`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_products` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`revision` integer DEFAULT 1 NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`name` text NOT NULL,
	`brand` text DEFAULT '' NOT NULL,
	`category` text DEFAULT 'otros' NOT NULL,
	`size` text DEFAULT '' NOT NULL,
	`sku` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`price_cents` integer,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`stock` integer,
	`published` integer DEFAULT 0 NOT NULL,
	`supplier_id` text,
	`source_material_id` text,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`source_material_id`) REFERENCES `materials`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_products_source_material_id_unique` ON `shop_products` (`source_material_id`);