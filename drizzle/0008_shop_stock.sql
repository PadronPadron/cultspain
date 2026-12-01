CREATE TABLE IF NOT EXISTS `shop_documents` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`name` text NOT NULL,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`object_key` text NOT NULL,
	`sha256` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_documents_object_key_unique` ON `shop_documents` (`object_key`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `shop_stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`date` text NOT NULL,
	`product_id` text NOT NULL,
	`kind` text NOT NULL,
	`delta` integer NOT NULL,
	`stock_before` integer,
	`stock_after` integer NOT NULL,
	`unit_cost_cents` integer NOT NULL,
	`invoice_number` text DEFAULT '' NOT NULL,
	`reason` text DEFAULT '' NOT NULL,
	`actor` text NOT NULL,
	`order_id` text,
	`document_id` text,
	`event_key` text,
	FOREIGN KEY (`product_id`) REFERENCES `shop_products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `shop_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`document_id`) REFERENCES `shop_documents`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `shop_stock_movements_event_key_unique` ON `shop_stock_movements` (`event_key`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `shop_stock_product` ON `shop_stock_movements` (`product_id`);