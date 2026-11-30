CREATE TABLE `reader_settings` (
	`user_id` text NOT NULL,
	`language` text NOT NULL,
	`settings` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`user_id`, `language`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
