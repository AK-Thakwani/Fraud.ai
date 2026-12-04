jest.mock('../services/userService');
jest.mock('../services/cacheService');
jest.mock('../utils/logger');

const userService = require('../services/userService');
const cacheService = require('../services/cacheService');
const userController = require('../controllers/userController');

const makeResponse = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn(),
});

describe('user profile ID authorization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('hides another user profile before cache or database lookup', async () => {
    const req = { params: { id: '18' }, user: { id: 7 } };
    const res = makeResponse();

    await userController.getUserById(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(404);
    expect(userService.getUserById).not.toHaveBeenCalled();
    expect(cacheService.get).not.toHaveBeenCalled();
  });

  test('allows lookup of the authenticated user profile', async () => {
    const profile = { id: 7, name: 'Customer' };
    cacheService.get.mockResolvedValue(null);
    cacheService.CACHE_KEYS = { USER_PROFILE: (id) => `profile:${id}` };
    cacheService.CACHE_EXPIRY = { USER_PROFILE: 3600 };
    userService.getUserById.mockResolvedValue(profile);
    const req = { params: { id: '7' }, user: { id: 7 } };
    const res = makeResponse();

    await userController.getUserById(req, res, jest.fn());

    expect(userService.getUserById).toHaveBeenCalledWith('7');
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
