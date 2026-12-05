ALTER TABLE `team_changes` ADD `undone_at` text;--> statement-breakpoint
ALTER TABLE `team_changes` ADD `undone_by` integer REFERENCES users(id);