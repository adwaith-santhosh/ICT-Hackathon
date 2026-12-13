CREATE TABLE farmers (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    village VARCHAR(100) NOT NULL,
    primary_crop VARCHAR(50) NOT NULL
);

CREATE TABLE mandi_prices (
    id SERIAL PRIMARY KEY,
    market_name VARCHAR(100) NOT NULL,
    crop VARCHAR(50) NOT NULL,
    price_per_kg NUMERIC(10, 2) NOT NULL CHECK (price_per_kg > 0),
    distance_km INT NOT NULL CHECK (distance_km >= 0),
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (market_name, crop)
);

CREATE TABLE truck_slots (
    id SERIAL PRIMARY KEY,
    destination_market VARCHAR(100) NOT NULL,
    departure_time VARCHAR(50) NOT NULL,
    total_crates INT NOT NULL CHECK (total_crates > 0),
    available_crates INT NOT NULL CHECK (available_crates >= 0 AND available_crates <= total_crates),
    cost_per_crate NUMERIC(10, 2) NOT NULL CHECK (cost_per_crate >= 0)
);

CREATE TABLE bookings (
    id SERIAL PRIMARY KEY,
    farmer_id INT NOT NULL REFERENCES farmers(id),
    truck_slot_id INT NOT NULL REFERENCES truck_slots(id),
    crates_booked INT NOT NULL CHECK (crates_booked > 0),
    total_cost NUMERIC(10, 2) NOT NULL CHECK (total_cost >= 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE regional_alert_events (
    id SERIAL PRIMARY KEY,
    type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    message TEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO farmers (name, village, primary_crop) VALUES ('Ramesh Nair', 'Kazhakkoottam', 'Tomato');

INSERT INTO mandi_prices (market_name, crop, price_per_kg, distance_km) VALUES
    ('Chalai Wholesale Market', 'Tomato', 42.00, 18),
    ('Nedumangad Mandi', 'Tomato', 38.50, 24),
    ('Attingal Agro Market', 'Tomato', 36.00, 21),
    ('Chalai Wholesale Market', 'Banana', 48.00, 18),
    ('Nedumangad Mandi', 'Banana', 44.00, 24),
    ('Attingal Agro Market', 'Banana', 41.50, 21),
    ('Chalai Wholesale Market', 'Pepper', 72.00, 18),
    ('Nedumangad Mandi', 'Pepper', 68.00, 24),
    ('Attingal Agro Market', 'Pepper', 65.00, 21);

INSERT INTO truck_slots (destination_market, departure_time, total_crates, available_crates, cost_per_crate) VALUES
    ('Chalai Wholesale Market', 'Tomorrow · 4:30 AM', 40, 16, 35.00),
    ('Nedumangad Mandi', 'Tomorrow · 5:00 AM', 30, 12, 40.00);
