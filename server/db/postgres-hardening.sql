-- Production PostgreSQL Role Hardening for TrustVault
-- Run this script as a database superuser/owner after initial schema creation.
-- Replace `trustvault_app` with your application database role.

GRANT USAGE ON SCHEMA public TO trustvault_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE users, sessions, documents, document_blobs, document_shares TO trustvault_app;
GRANT SELECT, INSERT ON TABLE audit_logs TO trustvault_app;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE audit_logs FROM trustvault_app;
GRANT USAGE, SELECT ON SEQUENCE audit_logs_seq_seq TO trustvault_app;
