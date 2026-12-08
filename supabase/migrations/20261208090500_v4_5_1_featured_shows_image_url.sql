-- v4.5.1: Permite personalizar a imagem de capa de cada show/evento cadastrado no Admin
ALTER TABLE public.featured_shows
  ADD COLUMN IF NOT EXISTS image_url TEXT NOT NULL DEFAULT '';
