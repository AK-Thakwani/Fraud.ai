import requests
import json

def test_url_scan():
    url = "http://127.0.0.1:5002/scan-url"
    
    test_urls = [
        "https://www.google.com",
        "google.com",
        "http://free-gift-cards-now.com/login",
        "paypal.security-update.com/signin",
        "http://192.168.1.1/admin.html"
    ]
    
    for target in test_urls:
        print(f"\nScanning: {target}")
        try:
            response = requests.post(url, json={"url": target})
            if response.status_code == 200:
                print(json.dumps(response.json(), indent=2))
            else:
                print(f"Error {response.status_code}: {response.text}")
        except Exception as e:
            print(f"Connection failed: {e}")

if __name__ == "__main__":
    test_url_scan()
