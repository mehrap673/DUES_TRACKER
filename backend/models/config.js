// routes/config.js
export const config = {
  port: process.env.PORT || 5000,
  jwtSecret: process.env.JWT_SECRET,
  frontendUrl: process.env.FRONTEND_URL,
  jwtExpiration: '1d', // or whatever expiration time you prefer
  // other config variables
};