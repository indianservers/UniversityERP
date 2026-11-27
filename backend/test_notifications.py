"""
Test script for School Notifications Feature
Covers all notification types and operations
"""

import json
from datetime import datetime

BASE_URL = "http://localhost:8000/api"
ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "password"

# Test data
TEST_SCENARIOS = [
    {
        "name": "All Students Notification",
        "target_type": "all",
        "target_value": None,
        "message": "Important: School will be closed on Friday 15th April for maintenance"
    },
    {
        "name": "Class Specific Notification", 
        "target_type": "class",
        "target_value": "10",  # Adjust to actual class
        "message": "Class 10 - Mathematics exam postponed to next Monday"
    },
    {
        "name": "Section Specific Notification",
        "target_type": "section",
        "target_value": "10|A",  # Format: Class|Section
        "message": "Section 10-A: Sports day event on Saturday 16th"
    },
    {
        "name": "Individual Student Notification",
        "target_type": "student",
        "target_value": "S001",  # Adjust to actual student ID
        "message": "Your fee payment is due by end of month"
    },
    {
        "name": "Category Notification",
        "target_type": "category",
        "target_value": "NCC",
        "message": "NCC members: Mandatory training camp starting Monday"
    }
]

class NotificationTester:
    def __init__(self):
        import requests
        self.session = requests.Session()
        self.admin_token = None
        self.parent_token = None
        self.created_notifications = []
        
    def login_admin(self):
        """Login as admin"""
        print("\n[TEST] Logging in as admin...")
        response = self.session.post(f"{BASE_URL}/auth/login", json={
            "username": ADMIN_USERNAME,
            "password": ADMIN_PASSWORD
        })
        
        if response.status_code == 200:
            print("✓ Admin login successful")
            self.admin_token = response.cookies.get('erp_token')
            return True
        else:
            print(f"✗ Admin login failed: {response.text}")
            return False

    def test_create_notifications(self):
        """Test creating all types of notifications"""
        print("\n[TEST] Creating notifications for all scenarios...")
        
        for scenario in TEST_SCENARIOS:
            try:
                payload = {
                    "message": scenario["message"],
                    "target_type": scenario["target_type"],
                    "target_value": scenario["target_value"]
                }
                
                response = self.session.post(
                    f"{BASE_URL}/admin/notifications",
                    json=payload,
                    cookies={"erp_token": self.admin_token}
                )
                
                if response.status_code == 200 and response.json().get("status") == "success":
                    notif_id = response.json().get("notification_id")
                    target_count = response.json().get("target_count", 0)
                    self.created_notifications.append(notif_id)
                    print(f"✓ {scenario['name']}: ID={notif_id}, Targets={target_count}")
                else:
                    print(f"✗ {scenario['name']}: {response.json()}")
            except Exception as e:
                print(f"✗ {scenario['name']}: {str(e)}")

    def test_list_notifications(self):
        """Test listing notifications"""
        print("\n[TEST] Listing all notifications...")
        
        try:
            response = self.session.get(
                f"{BASE_URL}/admin/notifications",
                cookies={"erp_token": self.admin_token}
            )
            
            if response.status_code == 200:
                data = response.json()
                notifs = data.get("notifications", [])
                print(f"✓ Found {len(notifs)} notifications")
                
                for notif in notifs[:3]:
                    print(f"  - ID: {notif['id']}, Target: {notif['target_type']}, Read: {notif.get('read_count', 0)}/{notif.get('target_count', 0)}")
            else:
                print(f"✗ Failed to list notifications: {response.json()}")
        except Exception as e:
            print(f"✗ Error listing notifications: {str(e)}")

    def test_update_notification(self):
        """Test updating a notification"""
        if not self.created_notifications:
            print("\n[SKIP] No notifications to update")
            return
            
        print("\n[TEST] Updating a notification...")
        notif_id = self.created_notifications[0]
        
        try:
            payload = {
                "message": "UPDATED: New message for testing update functionality"
            }
            
            response = self.session.put(
                f"{BASE_URL}/admin/notifications/{notif_id}",
                json=payload,
                cookies={"erp_token": self.admin_token}
            )
            
            if response.status_code == 200 and response.json().get("status") == "success":
                print(f"✓ Notification {notif_id} updated successfully")
            else:
                print(f"✗ Update failed: {response.json()}")
        except Exception as e:
            print(f"✗ Error updating notification: {str(e)}")

    def test_get_classes(self):
        """Test getting available classes"""
        print("\n[TEST] Fetching available classes...")
        
        try:
            response = self.session.get(
                f"{BASE_URL}/admin/notifications/classes",
                cookies={"erp_token": self.admin_token}
            )
            
            if response.status_code == 200:
                classes = response.json().get("classes", [])
                print(f"✓ Found {len(classes)} classes/sections")
                
                for cls in classes[:5]:
                    print(f"  - Course: {cls.get('Course')}, Section: {cls.get('Section')}")
            else:
                print(f"✗ Failed to get classes: {response.json()}")
        except Exception as e:
            print(f"✗ Error getting classes: {str(e)}")

    def test_get_categories(self):
        """Test getting available categories"""
        print("\n[TEST] Fetching available categories...")
        
        try:
            response = self.session.get(
                f"{BASE_URL}/admin/notifications/categories",
                cookies={"erp_token": self.admin_token}
            )
            
            if response.status_code == 200:
                categories = response.json().get("categories", [])
                print(f"✓ Found {len(categories)} categories")
                
                for cat in categories:
                    print(f"  - {cat}")
            else:
                print(f"✗ Failed to get categories: {response.json()}")
        except Exception as e:
            print(f"✗ Error getting categories: {str(e)}")

    def test_delete_notification(self):
        """Test deleting a notification"""
        if not self.created_notifications:
            print("\n[SKIP] No notifications to delete")
            return
            
        print("\n[TEST] Deleting a notification...")
        notif_id = self.created_notifications[-1] if len(self.created_notifications) > 1 else self.created_notifications[0]
        
        try:
            response = self.session.delete(
                f"{BASE_URL}/admin/notifications/{notif_id}",
                cookies={"erp_token": self.admin_token}
            )
            
            if response.status_code == 200 and response.json().get("status") == "success":
                print(f"✓ Notification {notif_id} deleted successfully")
            else:
                print(f"✗ Delete failed: {response.json()}")
        except Exception as e:
            print(f"✗ Error deleting notification: {str(e)}")

    def run_all_tests(self):
        """Run all tests"""
        print("=" * 60)
        print("NOTIFICATION FEATURE TEST SUITE")
        print("=" * 60)
        
        if not self.login_admin():
            print("\n[FATAL] Cannot proceed without admin login")
            return
        
        self.test_get_classes()
        self.test_get_categories()
        self.test_create_notifications()
        self.test_list_notifications()
        self.test_update_notification()
        self.test_delete_notification()
        
        print("\n" + "=" * 60)
        print("TEST SUITE COMPLETED")
        print("=" * 60)

if __name__ == "__main__":
    tester = NotificationTester()
    tester.run_all_tests()
