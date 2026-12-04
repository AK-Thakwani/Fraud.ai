ALTER TABLE Users
    ADD COLUMN IF NOT EXISTS role VARCHAR(20) NOT NULL DEFAULT 'customer';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'users_role_check'
    ) THEN
        ALTER TABLE Users
            ADD CONSTRAINT users_role_check
            CHECK (role IN ('customer', 'analyst', 'admin'));
    END IF;
END;
$$;

-- Privileged role assignment is intentionally an operator-controlled database action.
