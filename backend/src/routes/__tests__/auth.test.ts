import request from 'supertest';
import app from '../../app';

describe('POST /auth/request-otp', () => {
  it('returns 200 with { message: "OTP sent" } for a valid phone', async () => {
    const res = await request(app)
      .post('/auth/request-otp')
      .send({ phone: '+911234567890' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ message: 'OTP sent' });
  });

  it('returns 400 when phone is missing', async () => {
    const res = await request(app)
      .post('/auth/request-otp')
      .send({});

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });
});

describe('POST /auth/verify-otp', () => {
  const phone = '+919876543210';

  beforeEach(async () => {
    // Seed an OTP for the phone number before each verify test
    await request(app)
      .post('/auth/request-otp')
      .send({ phone });
  });

  it('returns 200 with a JWT token when OTP is valid', async () => {
    const res = await request(app)
      .post('/auth/verify-otp')
      .send({ phone, otp: '123456' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('token');
    expect(typeof res.body.token).toBe('string');
    expect(res.body.token.length).toBeGreaterThan(0);
  });

  it('returns 401 when OTP is invalid', async () => {
    const res = await request(app)
      .post('/auth/verify-otp')
      .send({ phone, otp: '000000' });

    expect(res.status).toBe(401);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 when phone is missing', async () => {
    const res = await request(app)
      .post('/auth/verify-otp')
      .send({ otp: '123456' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });

  it('returns 400 when otp is missing', async () => {
    const res = await request(app)
      .post('/auth/verify-otp')
      .send({ phone });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
  });
});
