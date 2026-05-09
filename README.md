# ts-chat

基于 TypeScript 的聊天服务器，使用 gRPC + Protobuf 进行通信，MongoDB 存储数据，Redis 做缓存。

## 功能特性

- ✅ 用户登录/登出
- ✅ JWT Token 认证
- ✅ 发送消息（支持文本、图片、视频、文件）
- ✅ 拉取聊天记录
- ✅ 支持私聊和群聊
- ✅ 创建群聊
- ✅ 群成员管理（添加、移除、退出）
- ✅ 消息实时推送

## 技术栈

- **语言**: TypeScript
- **通信**: gRPC + Protobuf
- **数据库**: MongoDB (主存储) + Redis (缓存)
- **认证**: JWT

## 项目结构

```
ts-chat/
├── proto/              # Protobuf 协议定义
│   └── chat.proto
├── src/
│   ├── config/         # 配置文件
│   │   └── index.ts
│   ├── database/       # 数据库层
│   │   ├── mongodb.ts  # MongoDB 连接和模型
│   │   └── redis.ts    # Redis 连接和缓存操作
│   ├── services/       # 业务逻辑层
│   │   ├── authService.ts   # 认证服务
│   │   ├── messageService.ts # 消息服务
│   │   └── groupService.ts   # 群聊服务
│   ├── grpc/           # gRPC 服务实现
│   │   └── server.ts
│   ├── utils/          # 工具函数
│   │   ├── logger.ts
│   │   └── index.ts
│   └── index.ts        # 入口文件
├── dist/               # 编译输出目录
├── package.json
├── tsconfig.json
└── .env.example        # 环境变量示例
```

## 快速开始

### 1. 环境要求

- Node.js >= 16
- MongoDB >= 4.4
- Redis >= 6.0

### 2. 安装依赖

```bash
npm install
```

### 3. 配置环境变量

复制环境变量示例文件并修改配置：

```bash
cp .env.example .env
```

编辑 `.env` 文件：

```env
# 服务器配置
SERVER_PORT=50051
SERVER_HOST=0.0.0.0

# MongoDB 配置
MONGODB_URI=mongodb://localhost:27017/ts-chat

# Redis 配置
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DB=0

# JWT 配置
JWT_SECRET=your-super-secret-jwt-key-change-in-production
JWT_EXPIRES_IN=7d
```

### 4. 启动服务

开发模式（使用 ts-node）：

```bash
npm run dev
```

生产模式：

```bash
# 编译 TypeScript
npm run build

# 启动服务
npm start
```

## gRPC 服务接口

### AuthService (认证服务)

| 方法 | 请求 | 响应 | 描述 |
|------|------|------|------|
| Login | LoginRequest | LoginResponse | 用户登录 |
| Logout | LogoutRequest | LogoutResponse | 用户登出 |
| VerifyToken | VerifyTokenRequest | VerifyTokenResponse | 验证 Token |

### MessageService (消息服务)

| 方法 | 请求 | 响应 | 描述 |
|------|------|------|------|
| SendMessage | SendMessageRequest | SendMessageResponse | 发送消息 |
| GetMessages | GetMessagesRequest | GetMessagesResponse | 获取聊天记录 |
| SubscribeMessages | SubscribeRequest | stream Message | 订阅消息推送 |

### GroupService (群聊服务)

| 方法 | 请求 | 响应 | 描述 |
|------|------|------|------|
| CreateGroup | CreateGroupRequest | CreateGroupResponse | 创建群聊 |
| GetGroups | GetGroupsRequest | GetGroupsResponse | 获取群列表 |
| GetGroupMembers | GetGroupMembersRequest | GetGroupMembersResponse | 获取群成员 |
| AddGroupMembers | AddGroupMembersRequest | AddGroupMembersResponse | 添加群成员 |
| RemoveGroupMember | RemoveGroupMemberRequest | RemoveGroupMemberResponse | 移除群成员 |
| LeaveGroup | LeaveGroupRequest | LeaveGroupResponse | 退出群聊 |

## 使用示例

### 客户端连接示例 (Node.js)

```typescript
import * as grpc from '@grpc/grpc-js';
import * as protoLoader from '@grpc/proto-loader';

const packageDefinition = protoLoader.loadSync('proto/chat.proto', {});
const chatProto = grpc.loadPackageDefinition(packageDefinition) as any;

const client = new chatProto.chat.AuthService(
  'localhost:50051',
  grpc.credentials.createInsecure()
);

// 登录
client.login({ username: 'test', password: '123456' }, (err, response) => {
  if (err) {
    console.error('登录失败:', err);
    return;
  }
  console.log('登录成功:', response);
  // 保存 token 用于后续请求
});
```

## 缓存策略

Redis 缓存用于存储热数据，提高访问速度：

| 缓存类型 | Key 格式 | TTL |
|----------|---------|-----|
| 用户信息 | `user:info:{userId}` | 1 小时 |
| 用户 Token | `user:token:{userId}` | 1 小时 |
| 在线状态 | `user:online:{userId}` | 30 分钟 |
| 群聊信息 | `group:info:{groupId}` | 1 小时 |
| 群成员列表 | `group:members:{groupId}` | 1 小时 |

## 消息推送机制

消息推送通过 gRPC 流式响应实现：

1. 客户端调用 `SubscribeMessages` 建立长连接
2. 服务器将客户端的 stream 存储在内存中
3. 当有新消息时，服务器通过 stream 推送给客户端
4. 客户端断开或登出时，服务器清理 stream

## 注意事项

1. **密码安全**: 当前示例使用明文密码，生产环境请使用 bcrypt 等加密算法
2. **JWT 密钥**: 请修改 `.env` 中的 `JWT_SECRET` 为强随机字符串
3. **连接数**: 根据实际需求调整 MongoDB 和 Redis 的连接池大小
4. **日志**: 可通过设置 `LOG_LEVEL` 环境变量控制日志级别 (debug/info/warn/error)

## 开发计划

- [ ] 添加用户资料修改功能
- [ ] 添加消息已读/未读状态
- [ ] 添加黑名单功能
- [ ] 添加消息撤回功能
- [ ] 添加文件上传服务
- [ ] 添加服务监控和指标
