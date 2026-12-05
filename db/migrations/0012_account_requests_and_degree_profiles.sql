CREATE TABLE `account_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`username` text NOT NULL,
	`full_name` text NOT NULL,
	`email` text NOT NULL,
	`hashed_password` text,
	`message` text,
	`created_at` text NOT NULL,
	`decided_at` text,
	`decided_by` integer,
	`outcome` text,
	`user_id` integer,
	FOREIGN KEY (`decided_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `degrees` ADD `specialties` text;--> statement-breakpoint
ALTER TABLE `degrees` ADD `competences` text;