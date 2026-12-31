-- The bookcase a tag goes to in the library, like "work". The AI chooses it. With none, it goes to the one for the rest.
ALTER TABLE tags ADD COLUMN section TEXT;
