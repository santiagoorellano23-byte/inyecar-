-- Video opcional sin reconstruir adjuntos ni cambiar la restricción histórica de fotos.
ALTER TABLE adjuntos ADD COLUMN ingreso_video INTEGER NOT NULL DEFAULT 0 CHECK (ingreso_video IN (0,1));
