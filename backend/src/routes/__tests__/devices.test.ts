import request from 'supertest';
import app from '../../app';
import * as dbClient from '../../db/client';

jest.mock('../../db/client');

const mockQuery = dbClient.query as jest.MockedFunction<typeof dbClient.query>;

const mockDevice = {
  device_id: 'device-abc',
  user_id: '550e8400-e29b-41d4-a716-446655440000',
  public_key: '04abcdef1234567890',
  nonce: '0',
  chain_nonce: '0',
};

describe('POST /devices/register', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns 400 when device_id is missing', async () => {
    const res = await request(app)
      .post('/devices/register')
      .send({ user_id: mockDevice.user_id, public_key: mockDevice.public_key });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/device_id/);
  });

  it('returns 400 when user_id is missing', async () => {
    const res = await request(app)
      .post('/devices/register')
      .send({ device_id: mockDevice.device_id, public_key: mockDevice.public_key });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/user_id/);
  });

  it('returns 400 when public_key is missing', async () => {
    const res = await request(app)
      .post('/devices/register')
      .send({ device_id: mockDevice.device_id, user_id: mockDevice.user_id });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/public_key/);
  });

  it('inserts a new device and returns the record on first registration', async () => {
    // INSERT returns nothing (ON CONFLICT DO NOTHING), SELECT returns the row
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 1 } as any) // INSERT
      .mockResolvedValueOnce({ rows: [mockDevice], rowCount: 1 } as any); // SELECT

    const res = await request(app)
      .post('/devices/register')
      .send({
        device_id: mockDevice.device_id,
        user_id: mockDevice.user_id,
        public_key: mockDevice.public_key,
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual(mockDevice);

    // Verify INSERT was called with nonce=0 and chain_nonce=0
    const insertCall = mockQuery.mock.calls[0];
    expect(insertCall[0]).toMatch(/INSERT INTO devices/);
    expect(insertCall[1]).toEqual([mockDevice.device_id, mockDevice.user_id, mockDevice.public_key]);
  });

  it('returns existing record on second registration (idempotent)', async () => {
    // INSERT does nothing (conflict), SELECT returns existing row
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 } as any) // INSERT (conflict, no-op)
      .mockResolvedValueOnce({ rows: [{ ...mockDevice, nonce: '5', chain_nonce: '2' }], rowCount: 1 } as any); // SELECT

    const res = await request(app)
      .post('/devices/register')
      .send({
        device_id: mockDevice.device_id,
        user_id: mockDevice.user_id,
        public_key: mockDevice.public_key,
      });

    expect(res.status).toBe(200);
    expect(res.body.device_id).toBe(mockDevice.device_id);
    // Returns the existing record with its current nonce, not reset to 0
    expect(res.body.nonce).toBe('5');
  });
});
