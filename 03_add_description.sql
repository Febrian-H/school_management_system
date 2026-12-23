-- Run once on an existing database. Keeps your data.
USE SchoolManagementSystem;
ALTER TABLE Assessment ADD COLUMN Description VARCHAR(2000) NULL AFTER Title;
