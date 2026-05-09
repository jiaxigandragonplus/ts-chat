import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';
import * as path from 'path';
import { login, logout, verifyToken, AuthUser } from '../services/authService';
import { sendMessage, getMessages, ChatMessage } from '../services/messageService';
import { createGroup, getUserGroups, getGroupMembers, addGroupMembers, removeGroupMember, leaveGroup, GroupData, GroupMemberData } from '../services/groupService';
import { logger } from '../utils';

// 加载 proto 文件
const PROTO_PATH = path.join(__dirname, '../../proto/chat.proto');

const packageDefinition = protoLoader.loadSync(PROTO_PATH, {
  keepCase: true,
  longs: String,
  enums: String,
  defaults: true,
  oneofs: true,
});

const chatProto = grpc.loadPackageDefinition(packageDefinition) as any;

// 存储用户的 stream
const userStreams: Map<string, grpc.ServerWritableStream<any, any>> = new Map();

/**
 * 认证服务实现
 */
const authServiceImpl = {
  login: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { username, password } = call.request;
      const result = await login(username, password);
      
      if (result.success) {
        callback(null, {
          success: true,
          token: result.token,
          user: result.user,
          message: '登录成功',
        });
      } else {
        callback(null, {
          success: false,
          token: '',
          user: null,
          message: result.message,
        });
      }
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '登录失败',
      });
    }
  },

  logout: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token } = call.request;
      const userId = await verifyToken(token);
      
      if (!userId.valid || !userId.user) {
        callback(null, {
          success: false,
          message: '无效的 token',
        });
        return;
      }

      const result = await logout(userId.user.user_id);
      
      // 关闭用户的 stream
      const stream = userStreams.get(userId.user.user_id);
      if (stream) {
        stream.end();
        userStreams.delete(userId.user.user_id);
      }

      callback(null, result);
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '登出失败',
      });
    }
  },

  verifyToken: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token } = call.request;
      const result = await verifyToken(token);
      
      callback(null, {
        valid: result.valid,
        user: result.user || null,
      });
    } catch (error) {
      callback(null, {
        valid: false,
        user: null,
      });
    }
  },
};

/**
 * 消息服务实现
 */
const messageServiceImpl = {
  sendMessage: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, receiver_id, chat_type, type, content, extra } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          message: null,
          message_error: '无效的 token',
        });
        return;
      }

      const result = await sendMessage({
        senderId: authResult.user.user_id,
        senderName: authResult.user.username,
        senderAvatar: authResult.user.avatar,
        receiverId: receiver_id,
        chatType: chat_type as 'PRIVATE' | 'GROUP',
        type: type as 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM',
        content,
        extra,
      });

      if (result.success) {
        callback(null, {
          success: true,
          message: result.message,
          message_error: '',
        });
      } else {
        callback(null, {
          success: false,
          message: null,
          message_error: result.error,
        });
      }
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '发送消息失败',
      });
    }
  },

  getMessages: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, target_id, chat_type, limit, last_timestamp } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          messages: [],
          message: '无效的 token',
        });
        return;
      }

      const result = await getMessages(
        target_id,
        chat_type as 'PRIVATE' | 'GROUP',
        limit || 50,
        last_timestamp || 0
      );

      callback(null, {
        success: result.success,
        messages: result.messages || [],
        message: result.error || '',
      });
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '获取消息失败',
      });
    }
  },

  subscribeMessages: async (call: grpc.ServerWritableStream<any, any>) => {
    try {
      const { token } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        call.emit('error', new Error('无效的 token'));
        call.end();
        return;
      }

      const userId = authResult.user.user_id;

      // 如果已有订阅，先关闭
      const existingStream = userStreams.get(userId);
      if (existingStream) {
        existingStream.end();
      }

      // 存储 stream
      userStreams.set(userId, call);

      // 发送订阅成功消息
      call.write({
        message_id: 'system',
        sender_id: 'system',
        sender_name: 'System',
        sender_avatar: '',
        receiver_id: userId,
        chat_type: 'PRIVATE',
        type: 'SYSTEM',
        content: '消息订阅成功',
        timestamp: Date.now(),
        extra: '',
      });

      // 监听 stream 结束
      call.on('end', () => {
        userStreams.delete(userId);
      });

      call.on('error', () => {
        userStreams.delete(userId);
      });
    } catch (error) {
      call.emit('error', error);
      call.end();
    }
  },
};

/**
 * 群聊服务实现
 */
const groupServiceImpl = {
  createGroup: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, group_name, group_avatar, member_ids } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          group: null,
          message: '无效的 token',
        });
        return;
      }

      const result = await createGroup({
        groupName: group_name,
        groupAvatar: group_avatar || '',
        ownerId: authResult.user.user_id,
        ownerName: authResult.user.username,
        ownerAvatar: authResult.user.avatar,
        memberIds: member_ids || [],
      });

      callback(null, {
        success: result.success,
        group: result.group || null,
        message: result.message || '',
      });
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '创建群聊失败',
      });
    }
  },

  getGroups: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          groups: [],
          message: '无效的 token',
        });
        return;
      }

      const result = await getUserGroups(authResult.user.user_id);

      callback(null, {
        success: result.success,
        groups: result.groups || [],
        message: result.message || '',
      });
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '获取群列表失败',
      });
    }
  },

  getGroupMembers: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, group_id } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          members: [],
          message: '无效的 token',
        });
        return;
      }

      const result = await getGroupMembers(group_id);

      callback(null, {
        success: result.success,
        members: result.members || [],
        message: result.message || '',
      });
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '获取群成员失败',
      });
    }
  },

  addGroupMembers: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, group_id, member_ids } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          message: '无效的 token',
        });
        return;
      }

      const result = await addGroupMembers(group_id, member_ids || []);

      callback(null, result);
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '添加群成员失败',
      });
    }
  },

  removeGroupMember: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, group_id, member_id } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          message: '无效的 token',
        });
        return;
      }

      const result = await removeGroupMember(group_id, member_id);

      callback(null, result);
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '移除群成员失败',
      });
    }
  },

  leaveGroup: async (call: grpc.ServerUnaryCall<any, any>, callback: grpc.sendUnaryData<any>) => {
    try {
      const { token, group_id } = call.request;
      
      // 验证 token
      const authResult = await verifyToken(token);
      if (!authResult.valid || !authResult.user) {
        callback(null, {
          success: false,
          message: '无效的 token',
        });
        return;
      }

      const result = await leaveGroup(group_id, authResult.user.user_id);

      callback(null, result);
    } catch (error) {
      callback({
        code: grpc.status.INTERNAL,
        message: '退出群聊失败',
      });
    }
  },
};

/**
 * 创建并启动 gRPC 服务器
 */
export function createGrpcServer(port: string, host: string): grpc.Server {
  const server = new grpc.Server();

  // 注册服务
  server.addService(chatProto.chat.AuthService.service, authServiceImpl);
  server.addService(chatProto.chat.MessageService.service, messageServiceImpl);
  server.addService(chatProto.chat.GroupService.service, groupServiceImpl);

  // 绑定端口并启动
  server.bindAsync(
    `${host}:${port}`,
    grpc.ServerCredentials.createInsecure(),
    (error, boundPort) => {
      if (error) {
        logger.error('gRPC 服务器启动失败:', error);
        throw error;
      }
      logger.info(`gRPC 服务器运行在 ${host}:${boundPort}`);
    }
  );

  return server;
}

/**
 * 向用户推送消息
 */
export function pushMessageToUser(userId: string, message: ChatMessage): void {
  const stream = userStreams.get(userId);
  if (stream && !stream.writableEnded) {
    stream.write(message);
  }
}

/**
 * 向群聊推送消息
 */
export function pushMessageToGroup(groupId: string, message: ChatMessage): void {
  // 获取群成员并推送
  getGroupMembers(groupId).then((result) => {
    if (result.success && result.members) {
      for (const member of result.members) {
        pushMessageToUser(member.user_id, message);
      }
    }
  });
}
