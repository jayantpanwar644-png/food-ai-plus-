BEGIN;

CREATE TABLE alembic_version (
    version_num VARCHAR(32) NOT NULL, 
    CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num)
);

-- Running upgrade  -> 0001_initial_schema

CREATE TABLE users (
    id SERIAL NOT NULL, 
    email VARCHAR(255) NOT NULL, 
    password_hash VARCHAR(255) NOT NULL, 
    role VARCHAR(20) NOT NULL, 
    full_name VARCHAR(150) NOT NULL, 
    phone VARCHAR(40) NOT NULL, 
    is_active BOOLEAN DEFAULT true NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_users PRIMARY KEY (id), 
    CONSTRAINT ck_users_valid_role CHECK (role IN ('donor', 'ngo', 'delivery', 'admin'))
);

CREATE INDEX ix_users_id ON users (id);

CREATE UNIQUE INDEX ix_users_email ON users (email);

CREATE INDEX ix_users_role ON users (role);

CREATE TABLE donor_profiles (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    organization_name VARCHAR(200) NOT NULL, 
    organization_type VARCHAR(100) NOT NULL, 
    address VARCHAR(500) NOT NULL, 
    city VARCHAR(120) NOT NULL, 
    latitude FLOAT, 
    longitude FLOAT, 
    contact_person VARCHAR(150) NOT NULL, 
    contact_phone VARCHAR(40) NOT NULL, 
    fssai_license VARCHAR(100), 
    bio TEXT, 
    verified BOOLEAN DEFAULT true NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_donor_profiles PRIMARY KEY (id), 
    CONSTRAINT fk_donor_profiles_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_donor_profiles_user_id UNIQUE (user_id)
);

CREATE UNIQUE INDEX ix_donor_profiles_user_id ON donor_profiles (user_id);

CREATE INDEX ix_donor_profiles_city ON donor_profiles (city);

CREATE TABLE ngo_profiles (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    organization_name VARCHAR(200) NOT NULL, 
    registration_number VARCHAR(120), 
    focus_area VARCHAR(200) NOT NULL, 
    address VARCHAR(500) NOT NULL, 
    city VARCHAR(120) NOT NULL, 
    latitude FLOAT, 
    longitude FLOAT, 
    contact_person VARCHAR(150) NOT NULL, 
    contact_phone VARCHAR(40) NOT NULL, 
    service_radius_km FLOAT DEFAULT '25.0' NOT NULL, 
    beneficiary_capacity INTEGER DEFAULT '100' NOT NULL, 
    bio TEXT, 
    verified BOOLEAN DEFAULT true NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_ngo_profiles PRIMARY KEY (id), 
    CONSTRAINT ck_ngo_profiles_ngo_service_radius_positive CHECK (service_radius_km > 0), 
    CONSTRAINT ck_ngo_profiles_ngo_capacity_positive CHECK (beneficiary_capacity >= 1), 
    CONSTRAINT fk_ngo_profiles_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_ngo_profiles_user_id UNIQUE (user_id)
);

CREATE UNIQUE INDEX ix_ngo_profiles_user_id ON ngo_profiles (user_id);

CREATE INDEX ix_ngo_profiles_city ON ngo_profiles (city);

CREATE TABLE delivery_profiles (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    vehicle_type VARCHAR(80) NOT NULL, 
    vehicle_number VARCHAR(60) NOT NULL, 
    license_number VARCHAR(100), 
    address VARCHAR(500) NOT NULL, 
    city VARCHAR(120) NOT NULL, 
    latitude FLOAT, 
    longitude FLOAT, 
    service_radius_km FLOAT DEFAULT '25.0' NOT NULL, 
    is_available BOOLEAN DEFAULT true NOT NULL, 
    bio TEXT, 
    verified BOOLEAN DEFAULT true NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_delivery_profiles PRIMARY KEY (id), 
    CONSTRAINT ck_delivery_profiles_delivery_service_radius_positive CHECK (service_radius_km > 0), 
    CONSTRAINT fk_delivery_profiles_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_delivery_profiles_user_id UNIQUE (user_id)
);

CREATE UNIQUE INDEX ix_delivery_profiles_user_id ON delivery_profiles (user_id);

CREATE INDEX ix_delivery_profiles_city ON delivery_profiles (city);

CREATE TABLE password_reset_tokens (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    token_hash VARCHAR(128) NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    used_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_password_reset_tokens PRIMARY KEY (id), 
    CONSTRAINT fk_password_reset_tokens_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_password_reset_tokens_user_id ON password_reset_tokens (user_id);

CREATE UNIQUE INDEX ix_password_reset_tokens_token_hash ON password_reset_tokens (token_hash);

CREATE TABLE revoked_tokens (
    id SERIAL NOT NULL, 
    jti VARCHAR(64) NOT NULL, 
    user_id INTEGER NOT NULL, 
    expires_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    revoked_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_revoked_tokens PRIMARY KEY (id), 
    CONSTRAINT fk_revoked_tokens_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ix_revoked_tokens_jti ON revoked_tokens (jti);

CREATE INDEX ix_revoked_tokens_user_id ON revoked_tokens (user_id);

CREATE TABLE donations (
    id SERIAL NOT NULL, 
    donation_code VARCHAR(40) NOT NULL, 
    donor_id INTEGER NOT NULL, 
    accepted_ngo_id INTEGER, 
    accepted_request_id INTEGER, 
    food_name VARCHAR(200) NOT NULL, 
    food_category VARCHAR(80) NOT NULL, 
    food_description TEXT NOT NULL, 
    available_quantity_kg FLOAT NOT NULL, 
    remaining_quantity_kg FLOAT NOT NULL, 
    preparation_date VARCHAR(20) NOT NULL, 
    preparation_time VARCHAR(10) NOT NULL, 
    expiry_date VARCHAR(20) NOT NULL, 
    safe_consumption_deadline TIMESTAMP WITH TIME ZONE NOT NULL, 
    food_condition VARCHAR(40) NOT NULL, 
    storage_condition VARCHAR(40) NOT NULL, 
    estimated_people_served INTEGER NOT NULL, 
    pickup_location VARCHAR(200) NOT NULL, 
    complete_address VARCHAR(500) NOT NULL, 
    latitude FLOAT NOT NULL, 
    longitude FLOAT NOT NULL, 
    contact_number VARCHAR(40) NOT NULL, 
    additional_instructions TEXT, 
    is_safe_for_donation BOOLEAN DEFAULT true NOT NULL, 
    safety_notes TEXT, 
    status VARCHAR(30) DEFAULT 'available' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_donations PRIMARY KEY (id), 
    CONSTRAINT ck_donations_available_qty_positive CHECK (available_quantity_kg > 0), 
    CONSTRAINT ck_donations_remaining_qty_non_negative CHECK (remaining_quantity_kg >= 0), 
    CONSTRAINT ck_donations_people_served_positive CHECK (estimated_people_served >= 1), 
    CONSTRAINT ck_donations_valid_food_condition CHECK (food_condition IN ('freshly_cooked', 'refrigerated', 'packaged_sealed', 'room_temp_safe', 'unsafe', 'spoiled')), 
    CONSTRAINT ck_donations_valid_storage_condition CHECK (storage_condition IN ('hot_held', 'refrigerated', 'ambient_clean', 'improper')), 
    CONSTRAINT ck_donations_valid_donation_status CHECK (status IN ('available', 'accepted', 'pickup_scheduled', 'collected', 'delivered', 'completed', 'cancelled', 'expired', 'unsafe')), 
    CONSTRAINT fk_donations_donor_id_users FOREIGN KEY(donor_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_donations_accepted_ngo_id_users FOREIGN KEY(accepted_ngo_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_donations_id ON donations (id);

CREATE UNIQUE INDEX ix_donations_donation_code ON donations (donation_code);

CREATE INDEX ix_donations_donor_id ON donations (donor_id);

CREATE INDEX ix_donations_accepted_ngo_id ON donations (accepted_ngo_id);

CREATE INDEX ix_donations_food_category ON donations (food_category);

CREATE INDEX ix_donations_safe_consumption_deadline ON donations (safe_consumption_deadline);

CREATE INDEX ix_donations_pickup_location ON donations (pickup_location);

CREATE INDEX ix_donations_status ON donations (status);

CREATE TABLE donation_images (
    id SERIAL NOT NULL, 
    donation_id INTEGER NOT NULL, 
    file_name VARCHAR(255) NOT NULL, 
    file_url VARCHAR(500) NOT NULL, 
    storage_provider VARCHAR(40) NOT NULL, 
    content_type VARCHAR(80) NOT NULL, 
    file_size_bytes INTEGER NOT NULL, 
    is_primary BOOLEAN DEFAULT false NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_donation_images PRIMARY KEY (id), 
    CONSTRAINT fk_donation_images_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE CASCADE
);

CREATE INDEX ix_donation_images_donation_id ON donation_images (donation_id);

CREATE TABLE ngo_requirements (
    id SERIAL NOT NULL, 
    requirement_code VARCHAR(40) NOT NULL, 
    ngo_id INTEGER NOT NULL, 
    required_food_name VARCHAR(200) NOT NULL, 
    food_category VARCHAR(80) NOT NULL, 
    required_quantity_kg FLOAT NOT NULL, 
    people_to_feed INTEGER NOT NULL, 
    preferred_pickup_location VARCHAR(200) NOT NULL, 
    complete_address VARCHAR(500) NOT NULL, 
    latitude FLOAT NOT NULL, 
    longitude FLOAT NOT NULL, 
    max_distance_km FLOAT DEFAULT '25.0' NOT NULL, 
    required_delivery_time TIMESTAMP WITH TIME ZONE NOT NULL, 
    additional_requirements TEXT, 
    status VARCHAR(30) DEFAULT 'open' NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_ngo_requirements PRIMARY KEY (id), 
    CONSTRAINT ck_ngo_requirements_required_qty_positive CHECK (required_quantity_kg > 0), 
    CONSTRAINT ck_ngo_requirements_people_to_feed_positive CHECK (people_to_feed >= 1), 
    CONSTRAINT ck_ngo_requirements_max_distance_positive CHECK (max_distance_km > 0), 
    CONSTRAINT ck_ngo_requirements_valid_requirement_status CHECK (status IN ('open', 'matched', 'fulfilled', 'cancelled', 'expired')), 
    CONSTRAINT fk_ngo_requirements_ngo_id_users FOREIGN KEY(ngo_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_ngo_requirements_id ON ngo_requirements (id);

CREATE UNIQUE INDEX ix_ngo_requirements_requirement_code ON ngo_requirements (requirement_code);

CREATE INDEX ix_ngo_requirements_ngo_id ON ngo_requirements (ngo_id);

CREATE INDEX ix_ngo_requirements_food_category ON ngo_requirements (food_category);

CREATE INDEX ix_ngo_requirements_status ON ngo_requirements (status);

CREATE TABLE matches (
    id SERIAL NOT NULL, 
    donation_id INTEGER NOT NULL, 
    requirement_id INTEGER NOT NULL, 
    ngo_id INTEGER NOT NULL, 
    donor_id INTEGER NOT NULL, 
    overall_score FLOAT NOT NULL, 
    match_label VARCHAR(40) NOT NULL, 
    category_score FLOAT NOT NULL, 
    quantity_score FLOAT NOT NULL, 
    distance_score FLOAT NOT NULL, 
    freshness_score FLOAT NOT NULL, 
    pickup_feasibility_score FLOAT NOT NULL, 
    distance_km FLOAT NOT NULL, 
    remaining_safe_hours FLOAT NOT NULL, 
    explanation TEXT NOT NULL, 
    score_breakdown JSON NOT NULL, 
    is_eligible BOOLEAN DEFAULT true NOT NULL, 
    is_dismissed BOOLEAN DEFAULT false NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_matches PRIMARY KEY (id), 
    CONSTRAINT fk_matches_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE CASCADE, 
    CONSTRAINT fk_matches_requirement_id_ngo_requirements FOREIGN KEY(requirement_id) REFERENCES ngo_requirements (id) ON DELETE CASCADE, 
    CONSTRAINT fk_matches_ngo_id_users FOREIGN KEY(ngo_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_matches_donor_id_users FOREIGN KEY(donor_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT uq_match_donation_requirement UNIQUE (donation_id, requirement_id)
);

CREATE INDEX ix_matches_id ON matches (id);

CREATE INDEX ix_matches_donation_id ON matches (donation_id);

CREATE INDEX ix_matches_requirement_id ON matches (requirement_id);

CREATE INDEX ix_matches_ngo_id ON matches (ngo_id);

CREATE INDEX ix_matches_donor_id ON matches (donor_id);

CREATE INDEX ix_matches_overall_score ON matches (overall_score);

CREATE INDEX ix_matches_is_eligible ON matches (is_eligible);

CREATE TABLE donation_requests (
    id SERIAL NOT NULL, 
    donation_id INTEGER NOT NULL, 
    requirement_id INTEGER, 
    ngo_id INTEGER NOT NULL, 
    donor_id INTEGER NOT NULL, 
    match_result_id INTEGER, 
    requested_quantity_kg FLOAT NOT NULL, 
    proposed_pickup_time TIMESTAMP WITH TIME ZONE, 
    message TEXT, 
    initiated_by VARCHAR(20) NOT NULL, 
    status VARCHAR(20) DEFAULT 'pending' NOT NULL, 
    responded_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_donation_requests PRIMARY KEY (id), 
    CONSTRAINT ck_donation_requests_requested_qty_positive CHECK (requested_quantity_kg > 0), 
    CONSTRAINT ck_donation_requests_valid_initiated_by CHECK (initiated_by IN ('ngo', 'donor')), 
    CONSTRAINT ck_donation_requests_valid_request_status CHECK (status IN ('pending', 'accepted', 'rejected', 'cancelled')), 
    CONSTRAINT fk_donation_requests_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE CASCADE, 
    CONSTRAINT fk_donation_requests_requirement_id_ngo_requirements FOREIGN KEY(requirement_id) REFERENCES ngo_requirements (id) ON DELETE SET NULL, 
    CONSTRAINT fk_donation_requests_ngo_id_users FOREIGN KEY(ngo_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_donation_requests_donor_id_users FOREIGN KEY(donor_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_donation_requests_match_result_id_matches FOREIGN KEY(match_result_id) REFERENCES matches (id) ON DELETE SET NULL
);

CREATE INDEX ix_donation_requests_id ON donation_requests (id);

CREATE INDEX ix_donation_requests_donation_id ON donation_requests (donation_id);

CREATE INDEX ix_donation_requests_ngo_id ON donation_requests (ngo_id);

CREATE INDEX ix_donation_requests_donor_id ON donation_requests (donor_id);

CREATE INDEX ix_donation_requests_status ON donation_requests (status);

CREATE TABLE delivery_assignments (
    id SERIAL NOT NULL, 
    donation_id INTEGER NOT NULL, 
    donor_id INTEGER NOT NULL, 
    ngo_id INTEGER, 
    delivery_partner_id INTEGER, 
    current_status VARCHAR(40) DEFAULT 'Donation Created' NOT NULL, 
    pickup_scheduled_at TIMESTAMP WITH TIME ZONE, 
    collected_at TIMESTAMP WITH TIME ZONE, 
    delivered_at TIMESTAMP WITH TIME ZONE, 
    completed_at TIMESTAMP WITH TIME ZONE, 
    pickup_notes TEXT, 
    delivery_notes TEXT, 
    volunteer_name VARCHAR(150), 
    volunteer_phone VARCHAR(40), 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_delivery_assignments PRIMARY KEY (id), 
    CONSTRAINT ck_delivery_assignments_valid_tracking_stage CHECK (current_status IN ('Donation Created', 'Donation Accepted', 'Pickup Scheduled', 'Food Collected', 'Food Delivered', 'Donation Completed', 'Donation Cancelled')), 
    CONSTRAINT fk_delivery_assignments_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE CASCADE, 
    CONSTRAINT fk_delivery_assignments_donor_id_users FOREIGN KEY(donor_id) REFERENCES users (id) ON DELETE CASCADE, 
    CONSTRAINT fk_delivery_assignments_ngo_id_users FOREIGN KEY(ngo_id) REFERENCES users (id) ON DELETE SET NULL, 
    CONSTRAINT fk_delivery_assignments_delivery_partner_id_users FOREIGN KEY(delivery_partner_id) REFERENCES users (id) ON DELETE SET NULL, 
    CONSTRAINT uq_delivery_assignments_donation_id UNIQUE (donation_id)
);

CREATE INDEX ix_delivery_assignments_id ON delivery_assignments (id);

CREATE UNIQUE INDEX ix_delivery_assignments_donation_id ON delivery_assignments (donation_id);

CREATE INDEX ix_delivery_assignments_donor_id ON delivery_assignments (donor_id);

CREATE INDEX ix_delivery_assignments_ngo_id ON delivery_assignments (ngo_id);

CREATE INDEX ix_delivery_assignments_delivery_partner_id ON delivery_assignments (delivery_partner_id);

CREATE INDEX ix_delivery_assignments_current_status ON delivery_assignments (current_status);

CREATE TABLE delivery_history (
    id SERIAL NOT NULL, 
    delivery_assignment_id INTEGER NOT NULL, 
    donation_id INTEGER NOT NULL, 
    status VARCHAR(50) NOT NULL, 
    previous_status VARCHAR(50), 
    changed_by_user_id INTEGER, 
    changed_by_name VARCHAR(150), 
    notes TEXT, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_delivery_history PRIMARY KEY (id), 
    CONSTRAINT fk_delivery_history_delivery_assignment_id_delivery_assignments FOREIGN KEY(delivery_assignment_id) REFERENCES delivery_assignments (id) ON DELETE CASCADE, 
    CONSTRAINT fk_delivery_history_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE CASCADE, 
    CONSTRAINT fk_delivery_history_changed_by_user_id_users FOREIGN KEY(changed_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_delivery_history_id ON delivery_history (id);

CREATE INDEX ix_delivery_history_delivery_assignment_id ON delivery_history (delivery_assignment_id);

CREATE INDEX ix_delivery_history_donation_id ON delivery_history (donation_id);

CREATE TABLE notifications (
    id SERIAL NOT NULL, 
    user_id INTEGER NOT NULL, 
    title VARCHAR(200) NOT NULL, 
    message TEXT NOT NULL, 
    notification_type VARCHAR(50) NOT NULL, 
    related_entity_type VARCHAR(60), 
    related_entity_id INTEGER, 
    link_url VARCHAR(255), 
    is_read BOOLEAN DEFAULT false NOT NULL, 
    read_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_notifications PRIMARY KEY (id), 
    CONSTRAINT fk_notifications_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE INDEX ix_notifications_id ON notifications (id);

CREATE INDEX ix_notifications_user_id ON notifications (user_id);

CREATE INDEX ix_notifications_is_read ON notifications (is_read);

CREATE TABLE reported_issues (
    id SERIAL NOT NULL, 
    reporter_user_id INTEGER, 
    reporter_name VARCHAR(150) NOT NULL, 
    reporter_email VARCHAR(255) NOT NULL, 
    issue_type VARCHAR(40) NOT NULL, 
    donation_id INTEGER, 
    subject VARCHAR(200) NOT NULL, 
    description TEXT NOT NULL, 
    priority VARCHAR(20) NOT NULL, 
    status VARCHAR(20) DEFAULT 'open' NOT NULL, 
    admin_notes TEXT, 
    resolved_by_user_id INTEGER, 
    resolved_at TIMESTAMP WITH TIME ZONE, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_reported_issues PRIMARY KEY (id), 
    CONSTRAINT ck_reported_issues_valid_issue_type CHECK (issue_type IN ('contact_inquiry', 'food_safety', 'delivery_delay', 'quality_issue', 'account_issue', 'platform_bug', 'other')), 
    CONSTRAINT ck_reported_issues_valid_issue_priority CHECK (priority IN ('low', 'medium', 'high', 'critical')), 
    CONSTRAINT ck_reported_issues_valid_issue_status CHECK (status IN ('open', 'in_progress', 'resolved', 'dismissed')), 
    CONSTRAINT fk_reported_issues_reporter_user_id_users FOREIGN KEY(reporter_user_id) REFERENCES users (id) ON DELETE SET NULL, 
    CONSTRAINT fk_reported_issues_donation_id_donations FOREIGN KEY(donation_id) REFERENCES donations (id) ON DELETE SET NULL, 
    CONSTRAINT fk_reported_issues_resolved_by_user_id_users FOREIGN KEY(resolved_by_user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_reported_issues_id ON reported_issues (id);

CREATE INDEX ix_reported_issues_reporter_user_id ON reported_issues (reporter_user_id);

CREATE INDEX ix_reported_issues_status ON reported_issues (status);

CREATE TABLE activity_logs (
    id SERIAL NOT NULL, 
    user_id INTEGER, 
    actor_email VARCHAR(255), 
    actor_role VARCHAR(20), 
    action VARCHAR(100) NOT NULL, 
    entity_type VARCHAR(60) NOT NULL, 
    entity_id INTEGER, 
    details JSON NOT NULL, 
    created_at TIMESTAMP WITH TIME ZONE NOT NULL, 
    CONSTRAINT pk_activity_logs PRIMARY KEY (id), 
    CONSTRAINT fk_activity_logs_user_id_users FOREIGN KEY(user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX ix_activity_logs_id ON activity_logs (id);

CREATE INDEX ix_activity_logs_user_id ON activity_logs (user_id);

CREATE INDEX ix_activity_logs_action ON activity_logs (action);

CREATE INDEX ix_activity_logs_created_at ON activity_logs (created_at);

INSERT INTO alembic_version (version_num) VALUES ('0001_initial_schema') RETURNING alembic_version.version_num;

-- Running upgrade 0001_initial_schema -> 0002_add_live_driver_location

ALTER TABLE delivery_assignments ADD COLUMN driver_latitude FLOAT;

ALTER TABLE delivery_assignments ADD COLUMN driver_longitude FLOAT;

ALTER TABLE delivery_assignments ADD COLUMN driver_speed_kmh FLOAT;

ALTER TABLE delivery_assignments ADD COLUMN driver_location_updated_at TIMESTAMP WITH TIME ZONE;

UPDATE alembic_version SET version_num='0002_add_live_driver_location' WHERE alembic_version.version_num = '0001_initial_schema';

-- Running upgrade 0002_add_live_driver_location -> 0003_add_delivery_mode

ALTER TABLE delivery_assignments ADD COLUMN delivery_mode VARCHAR(20) DEFAULT 'partner' NOT NULL;

ALTER TABLE delivery_assignments ADD CONSTRAINT ck_delivery_assignments_valid_delivery_mode CHECK (delivery_mode IN ('partner', 'self_pickup'));

UPDATE alembic_version SET version_num='0003_add_delivery_mode' WHERE alembic_version.version_num = '0002_add_live_driver_location';

COMMIT;

