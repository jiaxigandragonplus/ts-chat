import { MessageModel, IMessage } from '../database/mongodb';
import { publishMessage } from '../database/redis';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils';

export interface ChatMessage {
  message_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string;
  receiver_id: string;
  chat_type: 'PRIVATE' | 'GROUP';
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM';
  content: string;
  timestamp: number;
  extra: string;
}

export interface SendMessageParams {
  senderId: string;
  senderName: string;
  senderAvatar: string;
  receiverId: string;
  chatType: 'PRIVATE' | 'GROUP';
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM';
  content: string;
  extra?: string;
}

/**
 * 发送消息
 */
export async function sendMessage(params: SendMessageParams): Promise<{ success: boolean; message?: ChatMessage; error?: string }> {
  try {
    const messageId = uuidv4();
    const timestamp = Date.now();

    const messageData: IMessage = {
      _id: messageId,
      senderId: params.senderId,
      receiverId: params.receiverId,
      chatType: params.chatType,
      type: params.type,
      content: params.content,
      extra: params.extra || '',
      timestamp: new Date(timestamp),
    };

    // 保存到数据库
    const message = await MessageModel.create(messageData);

    const chatMessage: ChatMessage = {
      message_id: message._id,
      sender_id: message.senderId,
      sender_name: params.senderName,
      sender_avatar: params.senderAvatar,
      receiver_id: message.receiverId,
      chat_type: message.chatType as 'PRIVATE' | 'GROUP',
      type: message.type as 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM',
      content: message.content,
      timestamp: message.timestamp.getTime(),
      extra: message.extra,
    };

    // 推送消息给接收者
    await publishMessage(params.receiverId, JSON.stringify({ type: 'new_message', data: chatMessage }));

    // 如果是群聊，需要推送给所有群成员（在群服务中处理）
    if (params.chatType === 'GROUP') {
      await publishMessage(`group:${params.receiverId}`, JSON.stringify({ type: 'new_message', data: chatMessage }));
    }

    return { success: true, message: chatMessage };
  } catch (error) {
    logger.error('发送消息失败:', error);
    return { success: false, error: '发送消息失败' };
  }
}

/**
 * 获取聊天记录
 */
export async function getMessages(
  targetId: string,
  chatType: 'PRIVATE' | 'GROUP',
  limit: number = 50,
  lastTimestamp: number = 0
): Promise<{ success: boolean; messages?: ChatMessage[]; error?: string }> {
  try {
    const query: any = {
      receiverId: targetId,
      chatType,
    };

    if (lastTimestamp > 0) {
      query.timestamp = { $lt: new Date(lastTimestamp) };
    }

    const messages = await MessageModel.find(query)
      .sort({ timestamp: -1 })
      .limit(limit)
      .lean();

    // 获取发送者信息（实际项目中应该批量获取并缓存）
    const chatMessages: ChatMessage[] = messages.map((msg) => ({
      message_id: msg._id,
      sender_id: msg.senderId,
      sender_name: '',  // 需要从用户服务获取
      sender_avatar: '',
      receiver_id: msg.receiverId,
      chat_type: msg.chatType as 'PRIVATE' | 'GROUP',
      type: msg.type as 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM',
      content: msg.content,
      timestamp: msg.timestamp.getTime(),
      extra: msg.extra,
    }));

    return { success: true, messages: chatMessages };
  } catch (error) {
    logger.error('获取消息失败:', error);
    return { success: false, error: '获取消息失败' };
  }
}
