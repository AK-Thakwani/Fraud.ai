import kaggle
import os

def download_dataset():
    dataset = 'uciml/sms-spam-collection-dataset'
    download_path = './data'
    
    print(f"Downloading {dataset}...")
    kaggle.api.dataset_download_files(dataset, path=download_path, unzip=True)
    print("Download complete and unzipped.")

if __name__ == '__main__':
    download_dataset()
