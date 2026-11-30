import joblib
import pandas as pd

def check_importance():
    model = joblib.load('models/url_phishing_model.joblib')
    importance = model.get_booster().get_score(importance_type='weight')
    print("Raw importance keys:", importance.keys())
    
    # Try to map again
    feat_names = ['url_len', '@', '?', '-', '=', '.', '#', '%', '+', '$', '!', '*', ',', '//', 
                  'abnormal_url', 'https', 'digits', 'letters', 'Shortining_Service', 'having_ip_address']
    
    mapped = {}
    for i, name in enumerate(feat_names):
        # XGBoost might use actual names if they were provided during fit
        if name in importance:
            mapped[name] = importance[name]
        elif f'f{i}' in importance:
            mapped[name] = importance[f'f{i}']
        else:
            mapped[name] = 0
            
    df = pd.Series(mapped).sort_values(ascending=False)
    print("\nMapped importance:")
    print(df)

if __name__ == "__main__":
    check_importance()
