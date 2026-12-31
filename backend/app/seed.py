"""Idempotent database bootstrap and optional sample data seeder.

Usage:
    python -m app.seed             # Creates admin account only (production-safe)
    python -m app.seed --demo      # Also inserts realistic Sonipat/Delhi demo records for testing
"""
import argparse
from datetime import timedelta

from app.core.config import settings
from app.core.security import hash_password, utcnow
from app.database.session import SessionLocal
from app.models.donation import Donation, FoodRequirement
from app.models.user import DeliveryProfile, DonorProfile, NGOProfile, User
from app.services.matching import recalculate_all_matches
from app.services.workflow import ensure_tracking_assignment


def seed_admin(db) -> User:
    email = settings.ADMIN_EMAIL.strip().lower()
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        print(f"[seed] Admin already exists: {email}")
        return existing

    admin = User(
        email=email,
        password_hash=hash_password(settings.ADMIN_PASSWORD),
        role="admin",
        full_name=settings.ADMIN_FULL_NAME,
        phone=settings.ADMIN_PHONE,
        is_active=True,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    print(f"[seed] Created admin account: {email}")
    return admin


def seed_demo_data(db) -> None:
    donor_email = "donor.heritage@example.org"
    ngo_email = "ngo.hopemeals@example.org"
    delivery_email = "driver.rohan@example.org"

    donor = db.query(User).filter(User.email == donor_email).first()
    if not donor:
        donor = User(
            email=donor_email,
            password_hash=hash_password("DonorPass123!"),
            role="donor",
            full_name="Rajesh Kapoor",
            phone="+91 9811011001",
            is_active=True,
        )
        db.add(donor)
        db.flush()
        db.add(
            DonorProfile(
                user_id=donor.id,
                organization_name="Grand Heritage Banquet",
                organization_type="Hotel",
                address="Sector 14, Main Market Road, Sonipat",
                city="Sonipat",
                latitude=28.9931,
                longitude=77.0151,
                contact_person="Rajesh Kapoor",
                contact_phone="+91 9811011001",
                fssai_license="FSSAI-HR-2025-10023",
                bio="Zero-waste banquet kitchen donating fresh vegetarian surplus daily.",
                verified=True,
            )
        )

    ngo = db.query(User).filter(User.email == ngo_email).first()
    if not ngo:
        ngo = User(
            email=ngo_email,
            password_hash=hash_password("NgoPass123!"),
            role="ngo",
            full_name="Anita Verma",
            phone="+91 9811022002",
            is_active=True,
        )
        db.add(ngo)
        db.flush()
        db.add(
            NGOProfile(
                user_id=ngo.id,
                organization_name="Hope Meals Foundation",
                registration_number="NGO-HR-2023-441",
                focus_area="Community Kitchen & Children's Shelter",
                address="Model Town, Near Civil Hospital, Sonipat",
                city="Sonipat",
                latitude=28.9985,
                longitude=77.0320,
                contact_person="Anita Verma",
                contact_phone="+91 9811022002",
                service_radius_km=25.0,
                beneficiary_capacity=250,
                bio="Serving fresh hot dinners to underserved families across Sonipat.",
                verified=True,
            )
        )

    driver = db.query(User).filter(User.email == delivery_email).first()
    if not driver:
        driver = User(
            email=delivery_email,
            password_hash=hash_password("DriverPass123!"),
            role="delivery",
            full_name="Rohan Malik",
            phone="+91 9811033003",
            is_active=True,
        )
        db.add(driver)
        db.flush()
        db.add(
            DeliveryProfile(
                user_id=driver.id,
                vehicle_type="Car / Van",
                vehicle_number="HR-10-AB-4521",
                license_number="HR10-2022-88412",
                address="Sector 15 Hub, Sonipat",
                city="Sonipat",
                latitude=28.9912,
                longitude=77.0245,
                service_radius_km=30.0,
                is_available=True,
                verified=True,
            )
        )

    db.flush()
    now = utcnow()
    today = now.strftime("%Y-%m-%d")

    if not db.query(Donation).filter(Donation.donation_code == "DON-SEED-001").first():
        d1 = Donation(
            donation_code="DON-SEED-001",
            donor_id=donor.id,
            food_name="Vegetable Pulao & Dal Tadka",
            food_category="Vegetarian",
            food_description="Freshly prepared vegetarian pulao with mixed vegetables and dal tadka packed in sealed stainless steel containers.",
            available_quantity_kg=50.0,
            remaining_quantity_kg=50.0,
            preparation_date=today,
            preparation_time="12:30",
            expiry_date=(now + timedelta(days=1)).strftime("%Y-%m-%d"),
            safe_consumption_deadline=now + timedelta(hours=10),
            food_condition="freshly_cooked",
            storage_condition="hot_held",
            estimated_people_served=150,
            pickup_location="Sonipat, Sector 14",
            complete_address="Grand Heritage Banquet, Service Gate B, Sector 14, Sonipat",
            latitude=28.9931,
            longitude=77.0151,
            contact_number="+91 9811011001",
            additional_instructions="Please bring thermal transport crates.",
            is_safe_for_donation=True,
            safety_notes="Safety verified with 10.0h remaining before deadline. Hot-held (>60°C) storage verified.",
            status="available",
        )
        db.add(d1)
        db.flush()
        ensure_tracking_assignment(db, d1, actor=donor)

    if not db.query(Donation).filter(Donation.donation_code == "DON-SEED-002").first():
        d2 = Donation(
            donation_code="DON-SEED-002",
            donor_id=donor.id,
            food_name="Sealed Bakery Bread & Muffins",
            food_category="Bakery",
            food_description="Unopened whole-wheat loaves and individually wrapped muffins from morning bakery batch.",
            available_quantity_kg=18.0,
            remaining_quantity_kg=18.0,
            preparation_date=today,
            preparation_time="08:00",
            expiry_date=(now + timedelta(days=2)).strftime("%Y-%m-%d"),
            safe_consumption_deadline=now + timedelta(hours=30),
            food_condition="packaged_sealed",
            storage_condition="ambient_clean",
            estimated_people_served=90,
            pickup_location="Sonipat, Sector 14",
            complete_address="Grand Heritage Bakery Counter, Sector 14, Sonipat",
            latitude=28.9934,
            longitude=77.0158,
            contact_number="+91 9811011001",
            is_safe_for_donation=True,
            safety_notes="Safety verified with 30.0h remaining before deadline. Clean ambient storage recorded.",
            status="available",
        )
        db.add(d2)
        db.flush()
        ensure_tracking_assignment(db, d2, actor=donor)

    if not db.query(FoodRequirement).filter(FoodRequirement.requirement_code == "REQ-SEED-001").first():
        r1 = FoodRequirement(
            requirement_code="REQ-SEED-001",
            ngo_id=ngo.id,
            required_food_name="Vegetarian Meals for Evening Drive",
            food_category="Vegetarian",
            required_quantity_kg=40.0,
            people_to_feed=120,
            preferred_pickup_location="Sonipat",
            complete_address="Hope Meals Shelter, Model Town, Sonipat",
            latitude=28.9985,
            longitude=77.0320,
            max_distance_km=25.0,
            required_delivery_time=now + timedelta(hours=5),
            additional_requirements="Strict vegetarian only.",
            status="open",
        )
        db.add(r1)
        db.flush()

    pairs, eligible = recalculate_all_matches(db)
    db.commit()
    print(f"[seed] Demo dataset ready. Evaluated {pairs} match pairs ({eligible} eligible).")
    print("[seed] Demo credentials:")
    print(f"  Donor:    {donor_email} / DonorPass123!")
    print(f"  NGO:      {ngo_email} / NgoPass123!")
    print(f"  Delivery: {delivery_email} / DriverPass123!")


def main() -> None:
    parser = argparse.ArgumentParser(description="Seed FoodBridge AI database")
    parser.add_argument("--demo", action="store_true", help="Insert realistic sample records for local testing")
    args = parser.parse_args()

    db = SessionLocal()
    try:
        seed_admin(db)
        if args.demo:
            seed_demo_data(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
