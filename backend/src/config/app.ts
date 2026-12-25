import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  host: process.env.HOST || '0.0.0.0',
  env: process.env.NODE_ENV || 'development',
  jwtSecret: process.env.JWT_SECRET || 'supersecret',
  jwtExpiration: process.env.JWT_EXPIRATION_MS ? parseInt(process.env.JWT_EXPIRATION_MS, 10) : 7 * 24 * 60 * 60 * 1000,
  corsOrigin: process.env.CORS_ORIGIN?.includes(',') 
    ? process.env.CORS_ORIGIN.split(',').map(o => o.trim().replace(/\/$/, ''))
    : (process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.replace(/\/$/, '') : '*'),
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
    folder: process.env.CLOUDINARY_FOLDER || 'hhgoa',
  },
  rateLimit: {
    global: parseInt(process.env.RATE_LIMIT_GLOBAL || '100', 10),
    uploadSignature: parseInt(process.env.RATE_LIMIT_UPLOAD_SIGNATURE || '5', 10),
    serveImage: parseInt(process.env.RATE_LIMIT_SERVE_IMAGE || '60', 10),
  },
  frontendUrl: (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, ''),
  email: {
    resendApiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM || 'SchemaFlow <onboarding@resend.dev>',
  },
};
