import {
  pgTable,
  serial,
  text,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const directoryListings = pgTable("directory_listings", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description").notNull(),
  category: text("category").notNull(),
  tags: text("tags").array().default([]),
  targetUrl: text("target_url"),
  promptOrCode: text("prompt_or_code"),
  isFeatured: boolean("is_featured").default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
});

export type DirectoryListing = typeof directoryListings.$inferSelect;
export type NewDirectoryListing = typeof directoryListings.$inferInsert;
