CREATE TABLE `team_changes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`project_id` integer NOT NULL,
	`first_student_id` integer NOT NULL,
	`first_name` text NOT NULL,
	`first_team` integer NOT NULL,
	`second_student_id` integer NOT NULL,
	`second_name` text NOT NULL,
	`second_team` integer NOT NULL,
	`revision` integer,
	`changed_by` integer,
	`changed_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`changed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `team_changes_project_id` ON `team_changes` (`project_id`);