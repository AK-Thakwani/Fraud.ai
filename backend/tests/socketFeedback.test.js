jest.mock('../config/db');
jest.mock('../utils/logger');

const db = require('../config/db');
const SocketManager = require('../websocket/socketManager');

describe('customer transaction feedback', () => {
  let client;
  let emit;
  let manager;

  beforeEach(() => {
    jest.clearAllMocks();
    client = {
      query: jest.fn()
        .mockResolvedValueOnce({}) // BEGIN
        .mockResolvedValueOnce({ rowCount: 1 }) // owned transaction
        .mockResolvedValueOnce({ rowCount: 0 }) // no pending cooling-off hold
        .mockResolvedValueOnce({ rowCount: 1 }) // record customer feedback
        .mockResolvedValueOnce({}), // COMMIT
      release: jest.fn(),
    };
    db.connect.mockResolvedValue(client);
    emit = jest.fn();
    manager = Object.create(SocketManager.prototype);
    manager.io = { to: jest.fn(() => ({ emit })) };
  });

  test('records feedback without turning customer opinion into a model label or score', async () => {
    await manager.handleUserFeedback('42', 'REJECTED', 7);

    const feedbackUpdate = client.query.mock.calls[3];
    expect(feedbackUpdate[0]).toMatch(/SET user_feedback = \$1, feedback_at = CURRENT_TIMESTAMP/);
    expect(feedbackUpdate[0]).not.toMatch(/is_fraud|fraud_probability|TrainingData/i);
    expect(feedbackUpdate[1]).toEqual(['Customer marked transaction rejected', '42', 7]);
    expect(db.query).not.toHaveBeenCalled();
    expect(emit).toHaveBeenCalledWith('transaction:updated', {
      transactionId: '42',
      userDecision: 'REJECTED',
    });
    expect(client.release).toHaveBeenCalled();
  });

  test('does not record feedback while a cooling-off hold is pending', async () => {
    client.query.mockReset()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });

    await expect(manager.handleUserFeedback('42', 'APPROVED', 7))
      .rejects.toThrow('Resolve the cooling-off hold before submitting transaction feedback');

    expect(client.query).toHaveBeenCalledTimes(4); // BEGIN, ownership, hold, ROLLBACK
    expect(client.query.mock.calls[3][0]).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
  });
});
