import React, { useState } from 'react';

export function FraudAlertModal({ alert, isOpen, onClose, onApprove, onReject, onAskAI }) {
  const [loading, setLoading] = useState(false);

  if (!isOpen || !alert) return null;

  const handleApprove = async () => {
    setLoading(true);
    try {
      await onApprove(alert.id);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const handleReject = async () => {
    setLoading(true);
    try {
      await onReject(alert.id);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const getRiskColor = (riskScore) => {
    if (riskScore < 0.3) return 'green';
    if (riskScore < 0.7) return 'yellow';
    return 'red';
  };

  const riskColor = getRiskColor(alert.riskScore);
  const riskColorBorder = `border-${riskColor}-500/50`;
  const riskColorText = `text-${riskColor}-400`;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50">
      <div className={`bg-gray-800 border ${riskColorBorder} rounded-lg p-6 max-w-md w-full mx-4 animate-in fade-in slide-in-from-top`}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className={`w-12 h-12 rounded-full bg-${riskColor}-500/20 flex items-center justify-center`}>
              <span className="text-2xl">🚨</span>
            </div>
            <div>
              <h2 className={`text-xl font-bold ${riskColorText}`}>Fraud Alert</h2>
              <p className="text-sm text-gray-400">High Risk Transaction Detected</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        {/* Alert Details */}
        <div className="space-y-3 mb-6 bg-gray-900/50 rounded p-4">
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Risk Score:</span>
            <span className={`font-bold ${riskColorText}`}>
              {(alert.riskScore * 100).toFixed(1)}%
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-gray-400">AI Confidence:</span>
            <span className="font-bold text-cyan-400">
              {(Math.abs((alert.riskScore || 0) - 0.5) * 2 * 100).toFixed(0)}%
            </span>
          </div>
          
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Amount:</span>
            <span className="font-bold text-white">
              ${alert.amount?.toFixed(2) || 'N/A'}
            </span>
          </div>
          
          <div className="flex justify-between items-center">
            <span className="text-gray-400">Merchant:</span>
            <span className="font-semibold text-gray-200">
              {alert.merchant || 'Unknown'}
            </span>
          </div>

          <div className="flex justify-between items-center">
            <span className="text-gray-400">Location:</span>
            <span className="font-semibold text-gray-200">
              {alert.location || 'Unknown'}
            </span>
          </div>

          {alert.reason && (
            <div className="pt-3 border-t border-gray-700">
              <p className="text-sm text-gray-400 mb-2">Reason:</p>
              <p className="text-sm text-gray-300 italic">{alert.reason}</p>
            </div>
          )}
        </div>

        {/* Advanced AI Action */}
        <div className="mb-4">
          <button
            onClick={() => onAskAI(alert)}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-secondary/10 text-secondary border border-secondary/30 hover:bg-secondary/20 shadow-[0_0_15px_rgba(121,227,255,0.15)] rounded-lg font-bold uppercase tracking-wider text-[11px] transition-all"
          >
            <span className="material-symbols-outlined text-sm">psychology</span>
            Ask Neural Sentinel for Instant Review
          </button>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={handleApprove}
            disabled={loading}
            className="flex-1 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg font-semibold transition-colors"
          >
            {loading ? 'Processing...' : '✓ Approve'}
          </button>
          <button
            onClick={handleReject}
            disabled={loading}
            className="flex-1 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-gray-600 disabled:cursor-not-allowed rounded-lg font-semibold transition-colors"
          >
            {loading ? 'Processing...' : '✕ Reject'}
          </button>
        </div>

        <p className="text-xs text-gray-500 mt-4 text-center">
          Your feedback helps improve fraud detection accuracy
        </p>
      </div>
    </div>
  );
}
