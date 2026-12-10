-- Suppliers maintain their own price quotes (one row per supplier and book variant).
ALTER TABLE supplier_variants
  ADD COLUMN valid_from DATE,
  ADD COLUMN note TEXT,
  ADD COLUMN updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now();
