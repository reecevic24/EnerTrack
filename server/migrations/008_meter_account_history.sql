ALTER TABLE facilities
    ADD COLUMN meter_account_number text NOT NULL DEFAULT '';

CREATE TABLE meter_monthly_readings (
    meter_account_number text NOT NULL,
    billing_month date NOT NULL,
    consumption_kwh numeric(16, 3) NOT NULL CHECK (consumption_kwh >= 0),
    bill_amount numeric(16, 2) NOT NULL CHECK (bill_amount >= 0),
    updated_by uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (meter_account_number, billing_month)
);

CREATE INDEX meter_monthly_readings_month_idx
    ON meter_monthly_readings (billing_month DESC);
