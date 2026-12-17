-- Undo for the quick-log row (and any voided event).
-- before_json holds the container columns this event changed, with the values they
-- had before it, e.g. {"watch":0} or {"state":"COLONIZING","coverage_pct":50}.
-- Voiding the event restores them, but only while it is still the latest event for
-- that container; otherwise the app says what it changed and leaves the rest to you.
-- Events recorded before this migration have NULL here and are never rolled back.

ALTER TABLE event_container ADD COLUMN before_json TEXT;
