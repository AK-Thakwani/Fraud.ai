export interface Transaction {
  id?: string;
  merchant: string;
  merchant_name?: string; // Add this
  category: string;
  time: string;
  amount: number;
  cardNumber?: string;
  risk: 'HIGH' | 'REVIEW' | 'SAFE' | 'VERIFIED' | 'FLAGGED' | 'DANGEROUS' | 'PHISHING' | 'MALWARE' | 'BLOCKED' | 'SUSPICIOUS'; // Expanded
  icon?: string;
  explanation?: string;
  riskScore?: number;
  isFraud?: boolean;
  recommendation?: string;
}