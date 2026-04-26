# NewAPI Provider Notes

验证时间：2026-04-21

这份说明基于当前项目目录下的实际 `curl` 测试结果整理，目标是先把你给的 NewAPI 网关调用方式摸清，再作为下一步代码接入的依据。

## 0. gpt-image-2 多图数量参数补充

补充验证时间：2026-04-26。

`gpt-image-2` 的官方/供应商文档存在 `n` 数量参数，但当前项目可用网关不能直接假设都支持一次返回 4 张：

- `1024token.one` 的 `/v1/images/generations` 使用 `n: 4`、`size: "1024x1024"` 时请求成功，但只返回 1 张。
- `1024token.one` 使用 `size: "1:1"`、`quality: "low"`、`n: 4` 时返回 502。
- `token.ithinkai.cn` 的 chat completions 包装接口使用 `n: 4` 时可解析到 2 张，不足 4 张。
- `newapi.pockgo.com` 的 chat completions 包装接口使用 `n: 4` 时可解析到 1 张。

因此代码必须使用 `OPENAI_IMAGE_MULTI_N_MODE` 和 `OPENAI_IMAGE_MULTI_N_UPSTREAMS` 做灰度开关，并通过 `scripts/probe-image-multi-n.mjs` 确认 `returnedCount === requestedCount` 后再开启。

## 1. 当前已确认的信息

- 鉴权方式：`Authorization: Bearer YOUR_API_KEY`
- OpenAI 兼容地址：`https://newapi.pockgo.com/v1/chat/completions`
- Gemini 原生地址：`https://newapi.pockgo.com/v1beta/models/{model}:generateContent`
- 你希望的计费口径：
  - 豆包 / 即梦文生图：`0.2 元 / 次`
  - Gemini 文生图：`0.5 元 / 次`
- DeepSeek 文生文后续也要接，但当前还没拿到明确的模型名和接口路径

## 2. 用当前 key 实测到的模型权限

用下面这条命令查了当前 token 可见模型：

```bash
curl https://newapi.pockgo.com/v1/models \
  -H "Authorization: Bearer YOUR_API_KEY"
```

返回里只有这两个模型：

```json
{
  "data": [
    {
      "id": "gemini-3.1-flash-image-preview",
      "supported_endpoint_types": ["openai", "gemini"]
    },
    {
      "id": "gemini-3-pro-image-preview",
      "supported_endpoint_types": ["openai", "gemini"]
    }
  ]
}
```

这说明：

- `gemini-3.1-flash-image-preview` 可以用
- `jimeng-4.5-4k` 当前 key 没权限
- `gemini-3.1-flash-image-preview-2k` 当前 key 也没权限

## 3. Gemini 文生图：OpenAI 兼容接口

这个已经实际跑通。

### curl

```bash
curl https://newapi.pockgo.com/v1/chat/completions \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  --data '{
    "model": "gemini-3.1-flash-image-preview",
    "messages": [
      {
        "role": "user",
        "content": "请生成一张极简风格的红色苹果插画，白色背景。"
      }
    ],
    "stream": false
  }'
```

### 实际响应结构

```json
{
  "id": "chatcmpl-...",
  "model": "gemini-3.1-flash-image-preview",
  "choices": [
    {
      "message": {
        "role": "assistant",
        "content": "![antigravity_image](https://cloudflarer2.nananobanana.com/png/1776786455672_106.png)"
      }
    }
  ]
}
```

### 关键结论

- 这个网关返回的不是 base64
- 返回的是一段 Markdown 图片文本
- 真正的图片地址在 `choices[0].message.content` 里面
- 实测图片 URL 可直接访问，响应头为 `content-type: image/png`

### 提取图片 URL 的方法

Shell:

```bash
sed -n 's/.*(\(https:[^)]*\)).*/\1/p'
```

JavaScript:

```ts
const content = data.choices?.[0]?.message?.content ?? ""
const match = content.match(/\((https:\/\/[^)]+)\)/)
const imageUrl = match?.[1] ?? null
```

## 4. Gemini 文生图：Gemini 原生接口

这个地址也能打通，但 NewAPI 这个网关有一个不标准的兼容行为。

按 Gemini 官方常见写法，只传 `contents` 时，会报：

```json
{
  "error": {
    "message": "Model name not specified, model name cannot be empty"
  }
}
```

加上 `model` 和 `contents` 后，又会报：

```json
{
  "error": {
    "message": "field messages is required"
  }
}
```

只传 `model` 和 `messages` 时，又会报：

```json
{
  "error": {
    "message": "contents is required"
  }
}
```

最后实测能成功的写法，是同时传 `model`、`contents`、`messages`。

### curl

```bash
curl https://newapi.pockgo.com/v1beta/models/gemini-3.1-flash-image-preview:generateContent \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  --data '{
    "model": "gemini-3.1-flash-image-preview",
    "contents": [
      {
        "parts": [
          {
            "text": "请生成一张极简风格的红色苹果插画，白色背景。"
          }
        ]
      }
    ],
    "messages": [
      {
        "role": "user",
        "content": "请生成一张极简风格的红色苹果插画，白色背景。"
      }
    ],
    "stream": false
  }'
```

### 实际响应结构

```json
{
  "candidates": [
    {
      "content": {
        "role": "model",
        "parts": [
          {
            "text": "![antigravity_image](https://cloudflarer2.nananobanana.com/png/1776786542378_408.png)"
          }
        ]
      }
    }
  ]
}
```

### 关键结论

- 这个原生端点在当前网关上能用
- 但它不是标准 Gemini 请求格式
- 如果后面要在项目里接这个原生端点，必须按上面的“兼容写法”发
- 从维护成本看，现阶段更建议直接走 OpenAI 兼容接口

## 5. 即梦 / 豆包文生图

你给的目标模型是：

```text
jimeng-4.5-4k
```

我已经用 OpenAI 兼容接口实际请求过：

```bash
curl https://newapi.pockgo.com/v1/chat/completions \
  -H "Authorization: Bearer YOUR_API_KEY" \
  -H "Content-Type: application/json" \
  --data '{
    "model": "jimeng-4.5-4k",
    "messages": [
      {
        "role": "user",
        "content": "请生成一张极简风格的红色苹果插画，白色背景。"
      }
    ],
    "stream": false
  }'
```

当前返回：

```json
{
  "error": {
    "message": "This token has no access to model jimeng-4.5-4k"
  }
}
```

### 这意味着什么

- 接口路径本身没问题
- 当前阻塞点不是参数格式
- 当前阻塞点是这把 key 没开 `jimeng-4.5-4k` 权限

只要你后面换一把有权限的 key，或者后台把这个模型授权给当前 key，这条 `curl` 大概率就能直接通。

## 6. 对这个项目的直接影响

当前项目里现有的出图路由是：

- `/Users/ningdali/Documents/个人ip/单词卡片/app/api/generate/route.ts`

这里现在假设模型会返回 `files[].base64`，但你这个网关的 Gemini 实际返回的是 Markdown 图片链接，所以后面真正接代码时要改成：

1. 直接 `fetch` NewAPI 网关
2. 读取文本字段里的 Markdown
3. 解析出图片 URL
4. 把图片 URL 回传给前端

另外，这个项目后面建议补三个配置项：

```env
NEWAPI_BASE_URL=https://newapi.pockgo.com
NEWAPI_API_KEY=...
NEWAPI_GEMINI_IMAGE_MODEL=gemini-3.1-flash-image-preview
NEWAPI_JIMENG_IMAGE_MODEL=jimeng-4.5-4k
NEWAPI_DEEPSEEK_TEXT_MODEL=...
```

## 7. 下一步建议

下一步我们可以直接把代码接上，建议按这个顺序做：

1. 先把 `/app/api/generate` 改成支持 `gemini` 和 `jimeng` 两个 provider
2. Gemini 先接通，因为当前 key 已经能跑
3. 即梦先把代码路径留好，等你补一把有权限的 key 再验收
4. `/app/api/expand` 再切到 DeepSeek 文生文

## 8. DeepSeek 还缺什么

要把 DeepSeek 一起接上，我还需要你补这几项里至少前两项：

- 模型名
- 接口路径
- 是否和 NewAPI 共用同一个 Base URL
- 是否和当前 token 共用同一个 key

## 9. 2026-04-21 二次验证更新

你补完模型列表后，我又重新测了一轮，最新结论如下：

- `/v1/models` 里已经能看到 `jimeng-4.5-4k`
- 但实际请求 `jimeng-4.5-4k` 时报错变成了：

```json
{
  "error": {
    "message": "{\"error\":{\"code\":\"model_not_found\",\"message\":\"No available channel for model jimeng-4.5-4k under group default (distributor)\"}}"
  }
}
```

这说明：

- 模型权限/展示列表已经同步到了
- 但后台分组 `default` 下面还没有可用的即梦渠道
- 所以代码可以先接好，但当前线上实际调用仍可能失败

另外两条关于 DeepSeek 的最新信息：

- `deepseek-v3.1` 已在 `2026-04-15` 下线，实际返回 `410 Gone`
- `deepseek-v3.2` 走 `/v1/chat/completions` 时，当前实测在 20-25 秒内没有返回，表现为超时

因此项目接入建议已经更新为：

- 图片生成默认优先走 `gemini`
- 工作台保留 `jimeng` 入口，但需要明确提示通道可能暂时不可用
- 文生文正式切到 `deepseek-v3.2`
- 代码侧必须实现超时处理和用户可读报错
