import requests
import json

def test_message_scan():
    url = "http://127.0.0.1:5002/scan-message"
    
    test_messages = [
        "Hey mum, it's me. My phone broke, can you message me on this new number +447812345678 and I need to borrow $500 for a new phone urgently.",
        "URGENT: Your PayPal account has been limited. Please click the link to verify your identity: http://paypal-update.com",
        "Hi John, are we still on for lunch tomorrow at 12?",
        "Don't forget to buy milk on your way home please!",
        "WINNER! You have been selected to win a free iPhone 15. Text 'WIN' to 81234 now!"
    ]
    
    for msg in test_messages:
        print(f"\nScanning: '{msg[:50]}...'")
        try:
            response = requests.post(url, json={"message": msg})
            if response.status_code == 200:
                print(json.dumps(response.json(), indent=2))
            else:
                print(f"Error {response.status_code}: {response.text}")
        except Exception as e:
            print(f"Connection failed: {e}")

if __name__ == "__main__":
    test_message_scan()
