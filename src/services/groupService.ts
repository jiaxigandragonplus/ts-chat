import { GroupModel, IGroup, IGroupMember } from '../database/mongodb';
import { cacheGroupInfo, getCachedGroupInfo, deleteGroupCache, cacheGroupMembers, getCachedGroupMembers, publishMessage } from '../database/redis';
import { v4 as uuidv4 } from 'uuid';
import { UserModel } from '../database/mongodb';
import { logger } from '../utils';

export interface GroupData {
  group_id: string;
  group_name: string;
  group_avatar: string;
  owner_id: string;
  members: GroupMemberData[];
  created_at: number;
}

export interface GroupMemberData {
  user_id: string;
  username: string;
  avatar: string;
  is_owner: boolean;
  joined_at: number;
}

export interface CreateGroupParams {
  groupName: string;
  groupAvatar: string;
  ownerId: string;
  ownerName: string;
  ownerAvatar: string;
  memberIds: string[];
}

/**
 * 创建群聊
 */
export async function createGroup(params: CreateGroupParams): Promise<{ success: boolean; group?: GroupData; message?: string }> {
  try {
    const groupId = uuidv4();
    const now = new Date();

    // 构建成员列表
    const members: IGroupMember[] = [
      {
        userId: params.ownerId,
        username: params.ownerName,
        avatar: params.ownerAvatar,
        isOwner: true,
        joinedAt: now,
      },
    ];

    // 添加其他成员
    if (params.memberIds.length > 0) {
      const otherMembers = await UserModel.find({ _id: { $in: params.memberIds } });
      for (const member of otherMembers) {
        if (member._id !== params.ownerId) {
          members.push({
            userId: member._id,
            username: member.username,
            avatar: member.avatar,
            isOwner: false,
            joinedAt: now,
          });
        }
      }
    }

    const groupData: IGroup = {
      _id: groupId,
      groupName: params.groupName,
      groupAvatar: params.groupAvatar,
      ownerId: params.ownerId,
      members,
      createdAt: now,
    };

    const group = await GroupModel.create(groupData);

    const groupResponse: GroupData = {
      group_id: group._id,
      group_name: group.groupName,
      group_avatar: group.groupAvatar,
      owner_id: group.ownerId,
      members: group.members.map((m) => ({
        user_id: m.userId,
        username: m.username,
        avatar: m.avatar,
        is_owner: m.isOwner,
        joined_at: m.joinedAt.getTime(),
      })),
      created_at: group.createdAt.getTime(),
    };

    // 缓存群聊信息
    await cacheGroupInfo(group._id, JSON.stringify(groupResponse));
    await cacheGroupMembers(group._id, group.members.map((m) => m.userId));

    // 通知新成员
    for (const member of members) {
      if (member.userId !== params.ownerId) {
        await publishMessage(member.userId, JSON.stringify({
          type: 'group_invite',
          data: { group_id: group._id, group_name: group.groupName },
        }));
      }
    }

    return { success: true, group: groupResponse };
  } catch (error) {
    logger.error('创建群聊失败:', error);
    return { success: false, message: '创建群聊失败' };
  }
}

/**
 * 获取用户的群列表
 */
export async function getUserGroups(userId: string): Promise<{ success: boolean; groups?: GroupData[]; message?: string }> {
  try {
    const groups = await GroupModel.find({ 'members.userId': userId }).lean();

    const groupList: GroupData[] = groups.map((group) => ({
      group_id: group._id,
      group_name: group.groupName,
      group_avatar: group.groupAvatar,
      owner_id: group.ownerId,
      members: group.members.map((m) => ({
        user_id: m.userId,
        username: m.username,
        avatar: m.avatar,
        is_owner: m.isOwner,
        joined_at: m.joinedAt.getTime(),
      })),
      created_at: group.createdAt.getTime(),
    }));

    return { success: true, groups: groupList };
  } catch (error) {
    logger.error('获取群列表失败:', error);
    return { success: false, message: '获取群列表失败' };
  }
}

/**
 * 获取群成员
 */
export async function getGroupMembers(groupId: string): Promise<{ success: boolean; members?: GroupMemberData[]; message?: string }> {
  try {
    // 尝试从缓存获取
    const cachedMemberIds = await getCachedGroupMembers(groupId);
    if (cachedMemberIds && cachedMemberIds.length > 0) {
      const members = await UserModel.find({ _id: { $in: cachedMemberIds } });
      const group = await GroupModel.findById(groupId);
      if (group) {
        const memberList: GroupMemberData[] = members.map((m) => {
          const groupMember = group.members.find((gm) => gm.userId === m._id);
          return {
            user_id: m._id,
            username: m.username,
            avatar: m.avatar,
            is_owner: groupMember?.isOwner || false,
            joined_at: groupMember?.joinedAt.getTime() || Date.now(),
          };
        });
        return { success: true, members: memberList };
      }
    }

    // 从数据库获取
    const group = await GroupModel.findById(groupId);
    if (!group) {
      return { success: false, message: '群聊不存在' };
    }

    const memberList: GroupMemberData[] = group.members.map((m) => ({
      user_id: m.userId,
      username: m.username,
      avatar: m.avatar,
      is_owner: m.isOwner,
      joined_at: m.joinedAt.getTime(),
    }));

    // 缓存
    await cacheGroupMembers(groupId, group.members.map((m) => m.userId));

    return { success: true, members: memberList };
  } catch (error) {
    logger.error('获取群成员失败:', error);
    return { success: false, message: '获取群成员失败' };
  }
}

/**
 * 添加群成员
 */
export async function addGroupMembers(
  groupId: string,
  memberIds: string[]
): Promise<{ success: boolean; message?: string }> {
  try {
    const group = await GroupModel.findById(groupId);
    if (!group) {
      return { success: false, message: '群聊不存在' };
    }

    // 获取要添加的用户
    const users = await UserModel.find({ _id: { $in: memberIds } });
    const now = new Date();

    for (const user of users) {
      // 检查是否已经是成员
      if (!group.members.some((m) => m.userId === user._id)) {
        group.members.push({
          userId: user._id,
          username: user.username,
          avatar: user.avatar,
          isOwner: false,
          joinedAt: now,
        });

        // 通知新成员
        await publishMessage(user._id, JSON.stringify({
          type: 'group_invite',
          data: { group_id: groupId, group_name: group.groupName },
        }));
      }
    }

    await group.save();

    // 清除缓存
    await deleteGroupCache(groupId);

    return { success: true, message: '添加成员成功' };
  } catch (error) {
    logger.error('添加群成员失败:', error);
    return { success: false, message: '添加群成员失败' };
  }
}

/**
 * 移除群成员
 */
export async function removeGroupMember(
  groupId: string,
  memberId: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const group = await GroupModel.findById(groupId);
    if (!group) {
      return { success: false, message: '群聊不存在' };
    }

    // 检查是否是群主
    const member = group.members.find((m) => m.userId === memberId);
    if (member?.isOwner) {
      return { success: false, message: '群主不能移除自己，请转让群主后再操作' };
    }

    group.members = group.members.filter((m) => m.userId !== memberId);
    await group.save();

    // 清除缓存
    await deleteGroupCache(groupId);

    // 通知被移除的成员
    await publishMessage(memberId, JSON.stringify({
      type: 'group_remove',
      data: { group_id: groupId, group_name: group.groupName },
    }));

    return { success: true, message: '移除成员成功' };
  } catch (error) {
    logger.error('移除群成员失败:', error);
    return { success: false, message: '移除群成员失败' };
  }
}

/**
 * 退出群聊
 */
export async function leaveGroup(
  groupId: string,
  userId: string
): Promise<{ success: boolean; message?: string }> {
  try {
    const group = await GroupModel.findById(groupId);
    if (!group) {
      return { success: false, message: '群聊不存在' };
    }

    // 群主不能退出，只能转让或解散
    const member = group.members.find((m) => m.userId === userId);
    if (member?.isOwner) {
      return { success: false, message: '群主不能退出群聊，请转让群主后再操作' };
    }

    group.members = group.members.filter((m) => m.userId !== userId);
    await group.save();

    // 清除缓存
    await deleteGroupCache(groupId);

    return { success: true, message: '退出群聊成功' };
  } catch (error) {
    logger.error('退出群聊失败:', error);
    return { success: false, message: '退出群聊失败' };
  }
}

/**
 * 获取群信息
 */
export async function getGroupInfo(groupId: string): Promise<{ success: boolean; group?: GroupData; message?: string }> {
  try {
    // 尝试从缓存获取
    const cached = await getCachedGroupInfo(groupId);
    if (cached) {
      return { success: true, group: JSON.parse(cached) };
    }

    // 从数据库获取
    const group = await GroupModel.findById(groupId);
    if (!group) {
      return { success: false, message: '群聊不存在' };
    }

    const groupData: GroupData = {
      group_id: group._id,
      group_name: group.groupName,
      group_avatar: group.groupAvatar,
      owner_id: group.ownerId,
      members: group.members.map((m) => ({
        user_id: m.userId,
        username: m.username,
        avatar: m.avatar,
        is_owner: m.isOwner,
        joined_at: m.joinedAt.getTime(),
      })),
      created_at: group.createdAt.getTime(),
    };

    // 缓存
    await cacheGroupInfo(groupId, JSON.stringify(groupData));

    return { success: true, group: groupData };
  } catch (error) {
    logger.error('获取群信息失败:', error);
    return { success: false, message: '获取群信息失败' };
  }
}
