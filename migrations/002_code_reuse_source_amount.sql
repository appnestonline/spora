-- Spora 2.1
--
-- 1) A code in the trash can go to a new item. Codes stay unique: when a new item takes G1, the trashed G1
--    becomes G1~<id> (a '~' never appears in a real code). Restored, it gets G1 back if that is still free,
--    otherwise the next free code. An item outside the trash still never changes its code.
-- 2) How much of the parent (source) went into an item: 5 ml of a liquid culture, 2 pieces of agar, 25 % of a plate.

DROP TRIGGER item_code_immutable;
CREATE TRIGGER item_code_immutable BEFORE UPDATE OF code ON item
  WHEN NEW.code <> OLD.code AND OLD.deleted_at IS NULL
BEGIN SELECT RAISE(ABORT, 'an item code never changes (it is printed in the QR)'); END;

ALTER TABLE item ADD COLUMN source_amount REAL CHECK (source_amount IS NULL OR source_amount > 0);
ALTER TABLE item ADD COLUMN source_unit TEXT CHECK (source_unit IS NULL OR source_unit IN ('ml', 'g', 'kom', 'pct'));
