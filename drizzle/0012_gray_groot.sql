ALTER TABLE `shop_expenses` ADD `payment_status` text DEFAULT 'paid' NOT NULL;--> statement-breakpoint
ALTER TABLE `shop_expenses` ADD `paid_date` text DEFAULT '' NOT NULL;