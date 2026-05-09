import mongoose from 'mongoose';
import config from '../config';
import { logger } from '../utils';

export async function connectMongoDB(): Promise<void> {
  try {
    await mongoose.connect(config.mongodb.uri, config.mongodb.options);
    logger.info('MongoDB 连接成功');
  } catch (error) {
    logger.error('MongoDB 连接失败:', error);
    throw error;
  }
}

export async function disconnectMongoDB(): Promise<void> {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB 已断开连接');
  } catch (error) {
    logger.error('MongoDB 断开连接失败:', error);
  }
}

// 用户模型
export interface IUser {
  _id: string;
  username: string;
  password: string;
  avatar: string;
  createdAt: Date;
  lastLogin: Date;
}

const userSchema = new mongoose.Schema<IUser>({
  username: { type: String, required: true, unique: true, index: true },
  password: { type: String, required: true },
  avatar: { type: String, default: '' },
  createdAt: { type: Date, default: Date.now },
  lastLogin: { type: Date, default: Date.now },
});

export const UserModel = mongoose.model<IUser>('User', userSchema);

// 消息模型
export interface IMessage {
  _id: string;
  senderId: string;
  receiverId: string;  // 私聊时为目标用户 ID，群聊时为群 ID
  chatType: 'PRIVATE' | 'GROUP';
  type: 'TEXT' | 'IMAGE' | 'VIDEO' | 'FILE' | 'SYSTEM';
  content: string;
  extra: string;
  timestamp: Date;
}

const messageSchema = new mongoose.Schema<IMessage>({
  senderId: { type: String, required: true, index: true },
  receiverId: { type: String, required: true, index: true },
  chatType: { type: String, enum: ['PRIVATE', 'GROUP'], required: true },
  type: { type: String, enum: ['TEXT', 'IMAGE', 'VIDEO', 'FILE', 'SYSTEM'], required: true },
  content: { type: String, required: true },
  extra: { type: String, default: '' },
  timestamp: { type: Date, default: Date.now, index: true },
});

// 复合索引用于查询聊天记录
messageSchema.index({ receiverId: 1, chatType: 1, timestamp: -1 });

export const MessageModel = mongoose.model<IMessage>('Message', messageSchema);

// 群聊模型
export interface IGroup {
  _id: string;
  groupName: string;
  groupAvatar: string;
  ownerId: string;
  members: IGroupMember[];
  createdAt: Date;
}

export interface IGroupMember {
  userId: string;
  username: string;
  avatar: string;
  isOwner: boolean;
  joinedAt: Date;
}

const groupMemberSchema = new mongoose.Schema<IGroupMember>({
  userId: { type: String, required: true },
  username: { type: String, required: true },
  avatar: { type: String, default: '' },
  isOwner: { type: Boolean, default: false },
  joinedAt: { type: Date, default: Date.now },
}, { _id: false });

const groupSchema = new mongoose.Schema<IGroup>({
  groupName: { type: String, required: true },
  groupAvatar: { type: String, default: '' },
  ownerId: { type: String, required: true, index: true },
  members: { type: [groupMemberSchema], default: [] },
  createdAt: { type: Date, default: Date.now },
});

export const GroupModel = mongoose.model<IGroup>('Group', groupSchema);
