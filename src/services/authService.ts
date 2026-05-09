import { UserModel, IUser } from '../database/mongodb';
import { cacheUserInfo, getCachedUserInfo, deleteUserCache, setUserToken, deleteUserToken, setOnline, setOffline } from '../database/redis';
import config from '../config';
import jwt from 'jsonwebtoken';
import { logger } from '../utils';

export interface AuthUser {
  user_id: string;
  username: string;
  avatar: string;
  created_at: number;
  last_login: number;
}

/**
 * 用户登录
 */
export async function login(username: string, password: string): Promise<{ success: boolean; token?: string; user?: AuthUser; message?: string }> {
  try {
    // 查找用户
    const user = await UserModel.findOne({ username });
    if (!user) {
      return { success: false, message: '用户名或密码错误' };
    }

    // 验证密码（实际项目中应该使用 bcrypt 等加密方式）
    if (user.password !== password) {
      return { success: false, message: '用户名或密码错误' };
    }

    // 更新最后登录时间
    user.lastLogin = new Date();
    await user.save();

    // 生成 JWT token
    const token = jwt.sign(
      { userId: user._id, username: user.username },
      config.jwt.secret as jwt.Secret,
      { expiresIn: config.jwt.expiresIn } as jwt.SignOptions
    );

    // 缓存用户信息
    const authUser: AuthUser = {
      user_id: user._id,
      username: user.username,
      avatar: user.avatar,
      created_at: user.createdAt.getTime(),
      last_login: user.lastLogin.getTime(),
    };
    await cacheUserInfo(user._id, JSON.stringify(authUser));
    await setUserToken(user._id, token);

    // 设置在线状态
    await setOnline(user._id);

    return { success: true, token, user: authUser };
  } catch (error) {
    logger.error('登录失败:', error);
    return { success: false, message: '登录失败，请稍后重试' };
  }
}

/**
 * 用户登出
 */
export async function logout(userId: string): Promise<{ success: boolean; message?: string }> {
  try {
    // 删除 token 缓存
    await deleteUserToken(userId);
    // 设置离线状态
    await setOffline(userId);
    // 清除用户信息缓存
    await deleteUserCache(userId);

    return { success: true, message: '登出成功' };
  } catch (error) {
    logger.error('登出失败:', error);
    return { success: false, message: '登出失败，请稍后重试' };
  }
}

/**
 * 验证 token
 */
export async function verifyToken(token: string): Promise<{ valid: boolean; user?: AuthUser }> {
  try {
    // 验证 JWT
    const decoded = jwt.verify(token, config.jwt.secret) as { userId: string; username: string };
    if (!decoded || !decoded.userId) {
      return { valid: false };
    }

    // 从缓存获取用户信息
    const cachedUser = await getCachedUserInfo(decoded.userId);
    if (cachedUser) {
      return { valid: true, user: JSON.parse(cachedUser) };
    }

    // 从数据库获取用户信息
    const user = await UserModel.findById(decoded.userId);
    if (!user) {
      return { valid: false };
    }

    const authUser: AuthUser = {
      user_id: user._id,
      username: user.username,
      avatar: user.avatar,
      created_at: user.createdAt.getTime(),
      last_login: user.lastLogin.getTime(),
    };

    // 缓存用户信息
    await cacheUserInfo(user._id, JSON.stringify(authUser));

    return { valid: true, user: authUser };
  } catch (error) {
    logger.error('验证 token 失败:', error);
    return { valid: false };
  }
}

/**
 * 从 token 中提取用户 ID
 */
export async function getUserIdFromToken(token: string): Promise<string | null> {
  const result = await verifyToken(token);
  return result.valid && result.user ? result.user.user_id : null;
}
