/**
 * ISO 20022 Financial Payment Message Adapter
 * Translates pacs.008 (Financial Institution Transfer) XML messages into Fraud.ai features
 */

const { parseStringPromise } = require('xml2js');
const logger = require('../utils/logger');

/**
 * Parse an ISO 20022 pacs.008 XML message into a Fraud.ai transaction payload
 * @param {string} xmlString - Raw ISO 20022 XML string
 * @returns {Promise<Object>} Normalized transaction object
 */
const parseISO20022Pacs008 = async (xmlString) => {
  try {
    const result = await parseStringPromise(xmlString, { explicitArray: false });
    
    // Navigate Document -> FIToFICstmrCdtTrf -> CdtTrfTxInf
    const document = result.Document || result.doc || {};
    const root = document.FIToFICstmrCdtTrf || {};
    const txInfo = root.CdtTrfTxInf || (root.PmtInf ? root.PmtInf.CdtTrfTxInf : {}) || {};

    const amountObj = txInfo.IntrBkSttlmAmt || txInfo.Amt?.InstdAmt || { _: '0.00', $: { Ccy: 'USD' } };
    const amount = parseFloat(amountObj._ || amountObj) || 0.0;
    const currency = amountObj.$?.Ccy || 'USD';

    const cdtr = txInfo.Cdtr || {};
    const merchantName = cdtr.Nm || 'ISO-20022-Recipient';

    const dbtr = txInfo.Dbtr || {};
    const userId = dbtr.Id?.OrgId?.AnyBIC || dbtr.Nm || 'ISO-USER';

    const endToEndId = txInfo.PmtId?.EndToEndId || txInfo.PmtId?.TxId || `ISO-${Date.now()}`;

    logger.info(`🏦 ISO 20022 pacs.008 parsed: TX ${endToEndId} | Amt: ${amount} ${currency} | Recipient: ${merchantName}`);

    return {
      transactionId: endToEndId,
      userId,
      amount,
      currency,
      merchant_name: merchantName,
      category: 'Bank Transfer',
      payment_type: 'Bank Transfer',
      created_at: new Date().toISOString(),
      isoStandard: 'ISO 20022 pacs.008'
    };
  } catch (err) {
    logger.error('Failed to parse ISO 20022 XML message:', err.message);
    throw new Error(`Invalid ISO 20022 XML format: ${err.message}`);
  }
};

module.exports = {
  parseISO20022Pacs008
};
