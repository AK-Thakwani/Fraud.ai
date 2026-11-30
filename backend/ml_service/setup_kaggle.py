#!/usr/bin/env python3
"""
Setup script to download Kaggle fraud dataset
Before running:
1. Install Kaggle CLI: pip install kaggle
2. Get API key from https://www.kaggle.com/settings/account
3. Place kaggle.json in ~/.kaggle/
4. Run: python setup_kaggle.py
"""

import os
import sys
import subprocess
from pathlib import Path

def check_kaggle_installed():
    """Check if Kaggle CLI is installed"""
    try:
        import kaggle
        print("✅ Kaggle CLI installed")
        return True
    except ImportError:
        print("❌ Kaggle CLI not found. Installing...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "kaggle"])
        return True

def check_kaggle_credentials():
    """Check if Kaggle credentials exist"""
    kaggle_config = Path.home() / '.kaggle' / 'kaggle.json'
    if kaggle_config.exists():
        print("✅ Kaggle credentials found")
        return True
    else:
        print("❌ Kaggle credentials not found!")
        print("   1. Go to https://www.kaggle.com/settings/account")
        print("   2. Click 'Create New API Token'")
        print("   3. Place kaggle.json in ~/.kaggle/")
        return False

def download_dataset(dataset_name, output_dir):
    """Download dataset from Kaggle"""
    from kaggle.api.kaggle_api_extended import KaggleApi
    
    api = KaggleApi()
    api.authenticate()
    
    os.makedirs(output_dir, exist_ok=True)
    
    print(f"📥 Downloading {dataset_name}...")
    api.dataset_download_files(dataset_name, path=output_dir, unzip=True)
    print(f"✅ Downloaded to: {output_dir}")

def main():
    print("🔧 Kaggle Dataset Setup\n" + "=" * 50)
    
    if not check_kaggle_installed():
        return False
    
    if not check_kaggle_credentials():
        return False
    
    # Download primary dataset (best for fraud detection)
    try:
        print("\n📦 Downloading: Credit Card Fraud Detection")
        download_dataset("mlg-ulb/creditcardfraud", "data/kaggle_creditcard")
    except Exception as e:
        print(f"⚠️ Error: {e}")
    
    print("\n✅ Setup complete! Next: python prepare_data.py")
    return True

if __name__ == "__main__":
    success = main()
    sys.exit(0 if success else 1)
