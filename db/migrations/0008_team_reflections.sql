CREATE TABLE `activity_collaborations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`respondent_id` integer NOT NULL,
	`peer_id` integer NOT NULL,
	`response_id` integer NOT NULL,
	`survey_id` integer NOT NULL,
	`origin_project_id` integer NOT NULL,
	`submitted_at` text NOT NULL,
	FOREIGN KEY (`respondent_id`) REFERENCES `student_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`peer_id`) REFERENCES `student_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`response_id`) REFERENCES `survey_responses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`survey_id`) REFERENCES `survey_collections`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `activity_collaboration_student` ON `activity_collaborations` (`respondent_id`,`submitted_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `activity_collaboration_response_peer` ON `activity_collaborations` (`response_id`,`peer_id`);--> statement-breakpoint
ALTER TABLE `survey_collections` ADD `kind` text DEFAULT 'preparation' NOT NULL;--> statement-breakpoint
ALTER TABLE `survey_collections` ADD `launch_key` text;--> statement-breakpoint
ALTER TABLE `survey_collections` ADD `assignment_id` integer REFERENCES confirmed_assignments(id);--> statement-breakpoint
ALTER TABLE `survey_collections` ADD `assignment_snapshot` text;--> statement-breakpoint
CREATE UNIQUE INDEX `survey_collections_launch_key_unique` ON `survey_collections` (`launch_key`);