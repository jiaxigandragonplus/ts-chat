import { connectMongoDB, disconnectMongoDB } from './database/mongodb';
import { getRedisClient, disconnectRedis } from './database/redis';
import { createGrpcServer } from './grpc/server';
import config from './config';
import { logger } from './utils';

// 优雅关闭
async function gracefulShutdown() {
  logger.info('正在关闭服务器...');
  
  try {
    await disconnectMongoDB();
    await disconnectRedis();
    logger.info('服务器已安全关闭');
    process.exit(0);
  } catch (error) {
    logger.error('关闭服务器时出错:', error);
    process.exit(1);
  }
}

// 监听关闭信号
process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);
process.on('uncaughtException', (error) => {
  logger.error('未捕获的异常:', error);
  gracefulShutdown();
});
process.on('unhandledRejection', (reason, promise) => {
  logger.error('未处理的 Promise 拒绝:', reason);
  gracefulShutdown();
});

// 主函数
async function main() {
  try {
    logger.info('正在启动聊天服务器...');
    
    // 连接数据库
    await connectMongoDB();
    
    // 连接 Redis
    getRedisClient();
    
    // 启动 gRPC 服务器
    createGrpcServer(config.server.port, config.server.host);
    
    logger.info('聊天服务器启动完成');
  } catch (error) {
    logger.error('服务器启动失败:', error);
    process.exit(1);
  }
}

// 启动服务器
main();
