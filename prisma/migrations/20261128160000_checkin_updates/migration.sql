-- Daily check-in sweep: DM channels, mailboxes, practice, crypto podcasts.
ALTER TABLE "DayLog" ADD COLUMN "updates" JSONB;
