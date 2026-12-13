BEGIN;
SELECT pg_advisory_xact_lock(872010);
ALTER TABLE farmers ADD COLUMN IF NOT EXISTS phone text UNIQUE;
ALTER TABLE farmers ADD COLUMN IF NOT EXISTS email text UNIQUE,
 ADD COLUMN IF NOT EXISTS password_hash text, ADD COLUMN IF NOT EXISTS profile jsonb NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS sessions(token text PRIMARY KEY, farmer_id int REFERENCES farmers NOT NULL, expires timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS vehicles(id serial PRIMARY KEY, owner_id int NOT NULL REFERENCES farmers, vehicle varchar(40) NOT NULL, capacity int CHECK(capacity>0), UNIQUE(owner_id,vehicle));
ALTER TABLE truck_slots ADD COLUMN IF NOT EXISTS vehicle_id int REFERENCES vehicles,
 ADD COLUMN IF NOT EXISTS pickup text DEFAULT 'Kazhakkoottam', ADD COLUMN IF NOT EXISTS leaves timestamptz;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS request_id text, ADD COLUMN IF NOT EXISTS crop text,
 ADD COLUMN IF NOT EXISTS cancelled timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS booking_retry ON bookings(farmer_id,request_id);
CREATE TABLE IF NOT EXISTS sales(id serial PRIMARY KEY, farmer_id int REFERENCES farmers NOT NULL,crop text, market text, kg numeric CHECK(kg>0),price numeric CHECK(price>0),freight numeric CHECK(freight>=0),sold date NOT NULL, revenue numeric GENERATED ALWAYS AS (kg*price) STORED,net numeric GENERATED ALWAYS AS (kg*price-freight) STORED);
ALTER TABLE mandi_prices ADD COLUMN IF NOT EXISTS source text DEFAULT 'Demo', ADD COLUMN IF NOT EXISTS low numeric, ADD COLUMN IF NOT EXISTS high numeric, ADD COLUMN IF NOT EXISTS arrival date;
CREATE TABLE IF NOT EXISTS history(id serial PRIMARY KEY, price_id int REFERENCES mandi_prices, rate numeric, recorded timestamp,source text);
CREATE INDEX IF NOT EXISTS trend ON history(price_id,recorded DESC);
CREATE TABLE IF NOT EXISTS outbox(id bigserial PRIMARY KEY, kind text NOT NULL, farmer_id int REFERENCES farmers, message text NOT NULL,crop text, dedup text UNIQUE, created_at timestamptz DEFAULT now());
CREATE TABLE IF NOT EXISTS notices(id bigserial PRIMARY KEY,farmer_id int REFERENCES farmers,event_id bigint REFERENCES outbox,message text,created_at timestamptz DEFAULT now(),seen boolean DEFAULT false, UNIQUE(farmer_id,event_id));
CREATE OR REPLACE FUNCTION price_event() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' THEN
 INSERT INTO history(price_id,rate,recorded,source) VALUES(old.id,old.price_per_kg,old.updated_at,old.source);
 IF new.price_per_kg>=old.price_per_kg*1.1 THEN
 INSERT INTO outbox(kind,message,crop) VALUES('MARKET_PRICE_SPIKE_DETECTED',new.crop||' up at least 10% at '||new.market_name||' · '||new.source,new.crop);
 END IF;
 END IF;
 INSERT INTO outbox(kind,message,crop) VALUES('MARKET_PRICE_UPDATED',new.market_name||' · '||new.crop||' ₹'||new.price_per_kg||'/kg · '||new.source,new.crop);
 RETURN new;
END $$;
CREATE OR REPLACE TRIGGER rate_change AFTER INSERT OR UPDATE ON mandi_prices FOR EACH ROW EXECUTE FUNCTION price_event();
CREATE OR REPLACE FUNCTION notify_farmer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF new.kind IN ('NOTIFICATION_CREATED','LEGACY_IMPORT') THEN RETURN new; END IF;
 INSERT INTO notices(farmer_id,event_id,message)
 SELECT id,new.id,new.message FROM farmers WHERE (phone IS NOT NULL OR email IS NOT NULL) AND
 (new.farmer_id IS NULL OR id=new.farmer_id) AND
 CASE WHEN new.kind LIKE 'MARKET%' THEN lower(primary_crop)=lower(new.crop) AND profile->>'prices' IS DISTINCT FROM 'off'
 WHEN new.kind LIKE 'WEATHER%' THEN profile->>'weather' IS DISTINCT FROM 'off'
 ELSE profile->>'transport' IS DISTINCT FROM 'off' END;
 IF FOUND THEN INSERT INTO outbox(kind,message) VALUES('NOTIFICATION_CREATED','Inbox updated'); END IF;
 RETURN new;
END $$;
CREATE OR REPLACE TRIGGER inbox AFTER INSERT ON outbox FOR EACH ROW EXECUTE FUNCTION notify_farmer();
CREATE TABLE IF NOT EXISTS pickup_requests(
 id serial PRIMARY KEY, farmer_id int NOT NULL REFERENCES farmers, crop text NOT NULL, crates integer NOT NULL CHECK(crates BETWEEN 1 AND 10000),
 pickup text NOT NULL, market text NOT NULL, departure timestamptz NOT NULL, closed timestamptz, created_at timestamptz DEFAULT now());
CREATE INDEX IF NOT EXISTS open_requests ON pickup_requests(departure) WHERE closed IS NULL;
CREATE INDEX IF NOT EXISTS farmer_inbox ON notices(farmer_id,id DESC);
CREATE INDEX IF NOT EXISTS farmer_sales ON sales(farmer_id,id DESC);
CREATE INDEX IF NOT EXISTS farmer_bookings ON bookings(farmer_id,id DESC);
COMMIT;
