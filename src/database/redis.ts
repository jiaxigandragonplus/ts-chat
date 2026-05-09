import Redis from 'ioredis';
import config from '../config';
import { logger } from '../utils';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = new Redis({
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
      db: config.redis.db,
      keyPrefix: config.redis.keyPrefix,
      retryStrategy: (times) => {
        if (times > 10) {
          logger.error('Redis 重连次数过多，放弃重连');
          return null;
        }
        return Math.min(times * 100, 3000);
      },
    });

    redisClient.on('error', (err) => {
      logger.error('Redis 错误:', err);
    });

    redisClient.on('connect', () => {
      logger.info('Redis 连接成功');
    });

    redisClient.on('reconnecting', () => {
      logger.info('Redis 正在重连...');
    });
  }
  return redisClient;
}

export async function disconnectRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit();
    redisClient = null;
    logger.info('Redis 已断开连接');
  }
}

// ============ 缓存键定义 ============

const keys = {
  // 用户信息缓存
  userInfo: (userId: string) => `user:info:${userId}`,
  // 用户 token
  userToken: (userId: string) => `user:token:${userId}`,
  // 在线用户
  onlineUser: (userId: string) => `user:online:${userId}`,
  // 用户订阅的 stream
  userStream: (userId: string) => `user:stream:${userId}`,
  // 群聊信息缓存
  groupInfo: (groupId: string) => `group:info:${groupId}`,
  // 群成员列表
  groupMembers: (groupId: string) => `group:members:${groupId}`,
  // 消息缓存（最新消息）
  recentMessages: (targetId: string, chatType: string) => `messages:recent:${chatType}:${targetId}`,
};

// ============ 用户相关缓存 ============

export async function cacheUserInfo(userId: string, userData: string): Promise<void> {
  const client = getRedisClient();
  await client.setex(keys.userInfo(userId), config.cache.userInfoTTL, userData);
}

export async function getCachedUserInfo(userId: string): Promise<string | null> {
  const client = getRedisClient();
  return client.get(keys.userInfo(userId));
}

export async function deleteUserCache(userId: string): Promise<void> {
  const client = getRedisClient();
  await client.del(keys.userInfo(userId));
}

export async function setUserToken(userId: string, token: string): Promise<void> {
  const client = getRedisClient();
  await client.setex(keys.userToken(userId), config.cache.userInfoTTL, token);
}

export async function getUserToken(userId: string): Promise<string | null> {
  const client = getRedisClient();
  return client.get(keys.userToken(userId));
}

export async function deleteUserToken(userId: string): Promise<void> {
  const client = getRedisClient();
  await client.del(keys.userToken(userId));
}

// ============ 在线状态相关 ============

export async function setOnline(userId: string): Promise<void> {
  const client = getRedisClient();
  await client.setex(keys.onlineUser(userId), config.cache.onlineUserTTL, '1');
}

export async function setOffline(userId: string): Promise<void> {
  const client = getRedisClient();
  await client.del(keys.onlineUser(userId));
}

export async function isOnline(userId: string): Promise<boolean> {
  const client = getRedisClient();
  const status = await client.get(keys.onlineUser(userId));
  return status === '1';
}

// ============ 群聊相关缓存 ============

export async function cacheGroupInfo(groupId: string, groupData: string): Promise<void> {
  const client = getRedisClient();
  await client.setex(keys.groupInfo(groupId), config.cache.groupInfoTTL, groupData);
}

export async function getCachedGroupInfo(groupId: string): Promise<string | null> {
  const client = getRedisClient();
  return client.get(keys.groupInfo(groupId));
}

export async function deleteGroupCache(groupId: string): Promise<void> {
  const client = getRedisClient();
  await client.del(keys.groupInfo(groupId), keys.groupMembers(groupId));
}

export async function cacheGroupMembers(groupId: string, members: string[]): Promise<void> {
  const client = getRedisClient();
  if (members.length > 0) {
    await client.del(keys.groupMembers(groupId));
    await client.sadd(keys.groupMembers(groupId), members);
    await client.expire(keys.groupMembers(groupId), config.cache.groupInfoTTL);
  }
}

export async function getCachedGroupMembers(groupId: string): Promise<string[] | null> {
  const client = getRedisClient();
  return client.smembers(keys.groupMembers(groupId));
}

// ============ 消息推送相关 ============

/**
 * 向用户推送消息
 * 使用 Redis Pub/Sub 机制
 */
export async function publishMessage(userId: string, message: string): Promise<void> {
  const client = getRedisClient();
  await client.publish(keys.userStream(userId), message);
}

/**
 * 订阅用户消息
 * 返回一个订阅者实例
 */
export function subscribeUserMessages(
  userId: string,
  onMessage: (message: string) => void
): Redis {
  const client = getRedisClient();
  const subscriber = client.duplicate();
  subscriber.subscribe(keys.userStream(userId), (err, count) => {
    if (err) {
      logger.error(`订阅用户 ${userId} 消息失败:`, err);
    } else {
      logger.info(`用户 ${userId} 已订阅消息推送，当前订阅数：${count}`);
    }
  });
  subscriber.on('message', (channel, message) => {
    if (channel === keys.userStream(userId)) {
      onMessage(message);
    }
  });
  return subscriber;
}
