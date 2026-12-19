-- Local development bootstrap matching production `sms` schema isolation.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'sms_app') THEN
        CREATE ROLE sms_app WITH LOGIN PASSWORD 'sms_dev_password';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'synapse_app') THEN
        CREATE ROLE synapse_app WITH LOGIN PASSWORD 'synapse_dev_password';
    END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS sms AUTHORIZATION sms_app;
ALTER ROLE sms_app SET search_path TO sms, public;
GRANT USAGE ON SCHEMA sms TO synapse_app;
