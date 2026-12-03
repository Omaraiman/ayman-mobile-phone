CREATE TABLE `learner_accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`name` text NOT NULL,
	`code_hash` text NOT NULL,
	`archived` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `learner_username` ON `learner_accounts` (`username`);--> statement-breakpoint
CREATE TABLE `student_login_limits` (
	`key` text PRIMARY KEY NOT NULL,
	`attempts` integer NOT NULL,
	`window_started_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `student_limits_window` ON `student_login_limits` (`window_started_at`);--> statement-breakpoint
CREATE TABLE `student_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `learner_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `student_sessions_account` ON `student_sessions` (`account_id`);--> statement-breakpoint
CREATE INDEX `student_sessions_expiry` ON `student_sessions` (`expires_at`);--> statement-breakpoint
ALTER TABLE `students` ADD `account_id` text REFERENCES learner_accounts(id);--> statement-breakpoint
CREATE INDEX `students_account_lesson` ON `students` (`account_id`,`lesson_id`);