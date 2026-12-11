-- Add editable site content and cabin media columns
ALTER TABLE cabins
  ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '/images/hero.webp',
  ADD COLUMN IF NOT EXISTS photo_caption TEXT NOT NULL DEFAULT '';

UPDATE cabins
SET image_url = '/images/hero.webp',
    photo_caption = 'A quiet kind of happy.'
WHERE slug = 'bliss' AND (photo_caption = '' OR photo_caption IS NULL);

UPDATE cabins
SET image_url = '/images/escape.webp',
    photo_caption = 'A world of your own.'
WHERE slug = 'escape' AND (photo_caption = '' OR photo_caption IS NULL);

CREATE TABLE IF NOT EXISTS site_content (
  singleton_guard BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton_guard = TRUE),
  content JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'caabana_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON site_content TO caabana_app;
  END IF;
END
$$;
