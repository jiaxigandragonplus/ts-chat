export const config = {
  // 服务器配置
  server: {
    port: process.env.SERVER_PORT || '50051',
    host: process.env.SERVER_HOST || '0.0.0.0',
  },

  // MongoDB 配置
  mongodb: {
    uri: process.env.MONGODB_URI || 'mongodb://localhost:27017/ts-chat',
    options: {
      maxPoolSize: 10,
      minPoolSize: 5,
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 45000,
    },
  },

  // Redis 配置
  redis: {
    host: process.env.REDIS_HOST || 'localhost',
    port: parseInt(process.env.REDIS_PORT || '6379', 10),
    password: process.env.REDIS_PASSWORD || undefined,
    db: parseInt(process.env.REDIS_DB || '0', 10),
    keyPrefix: 'ts-chat:',
  },

  // JWT 配置
  jwt: {
    secret: process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  },

  // 缓存配置
  cache: {
    // 用户信息缓存时间（秒）
    userInfoTTL: 3600,
    // 在线用户缓存时间（秒）
    onlineUserTTL: 1800,
    // 消息缓存时间（秒）
    messageTTL: 86400,
    // 群聊信息缓存时间（秒）
    groupInfoTTL: 3600,
  },
};

export default config;
