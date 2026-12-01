ALTER TABLE meter_monthly_readings
    ADD COLUMN status text NOT NULL DEFAULT 'approved'
        CHECK (status IN ('pending', 'approved', 'rejected')),
    ADD COLUMN submitted_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN reviewed_at timestamptz,
    ADD COLUMN reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE meter_monthly_readings
    ALTER COLUMN status SET DEFAULT 'pending';

CREATE INDEX meter_monthly_readings_status_month_idx
    ON meter_monthly_readings (status, billing_month DESC);
