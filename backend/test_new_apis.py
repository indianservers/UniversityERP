import json

BASE_URL = "http://127.0.0.1:8000"

def test_fines():
    import requests
    print("Testing GET /api/feepayment/fines...")
    try:
        response = requests.get(f"{BASE_URL}/api/feepayment/fines")
        print(f"Status: {response.status_code}")
        print(f"Response: {response.json()}")
    except Exception as e:
        print(f"Error: {e}")

def test_misc_groups():
    import requests
    print("\nTesting GET /api/feepayment/misc-groups...")
    try:
        response = requests.get(f"{BASE_URL}/api/feepayment/misc-groups")
        print(f"Status: {response.status_code}")
        print(f"Response: {response.json()}")
    except Exception as e:
        print(f"Error: {e}")

if __name__ == "__main__":
    # Note: Make sure the server is running before executing this
    test_fines()
    test_misc_groups()
