# X-AnyLabeling Style AutoLabel Engine Checklist

本文档基于 `X_ANYLABELING_STYLE_AUTOLABEL_ENGINE_PLAN.md`，用于执行当前 `/layer-demo` 的高难度升级。

目标：不是继续做矩形 bbox demo，而是一步到位接入类 X-AnyLabeling 的自动标注调度系统，让 AI 生成图里的具体物体能被本地模型切出 mask，鼠标移动到物体上时显示清楚的贴边轮廓。

本清单只写两类内容：

- 代码层面：需要新增/改造哪些文件、模块、接口、脚本、配置。
- 验收层面：本地模型是否下载完成、是否能切出具体物品、hover 时是否显示物体轮廓。

不写“最终泛泛测试计划”。所有验收项都必须能对应到一个明确的本地能力或页面效果。

## 0. 硬性完成标准

- [x] `/layer-demo` 保持可访问，现有 bbox demo 不被破坏。
- [x] 输入 `机场值机英语场景` 后，返回的热点中至少 3 个具备 `mask.maskUrl`。
- [x] 鼠标 hover 到 `passport` 时，护照轮廓被清楚贴边高亮，不只是矩形框。
- [x] 鼠标 hover 到 `suitcase` 时，行李箱轮廓被清楚贴边高亮，不只是矩形框。
- [x] 鼠标 hover 到 `boarding pass` 或同类小票据对象时，票据主体轮廓被清楚贴边高亮。
- [x] mask 失败的对象仍能 fallback 到 bbox，不影响整张图使用。
- [x] 本地模型、权重、Python worker 都由项目脚本管理，不要求用户手动去各处找文件。
- [x] 模型权重不提交 git。
- [x] 真实 API key 不提交 git。
- [x] 不修改现有首页、现有主工作台、后台、计费、数据库 schema。

## 1. 文档和执行入口

- [x] 保留 `docs/flipbook-layer-demo/X_ANYLABELING_STYLE_AUTOLABEL_ENGINE_PLAN.md` 作为总方案。
- [x] 新增本 checklist：`docs/flipbook-layer-demo/X_ANYLABELING_STYLE_AUTOLABEL_CHECKLIST.md`。
- [x] checklist 明确区分代码完成项和验收完成项。
- [x] checklist 明确最终效果必须是 mask 轮廓，不是矩形框。
- [x] checklist 明确本地模型下载和本地可运行是交付范围。
- [x] checklist 明确 X-AnyLabeling 只作为架构模仿，不直接嵌入 PyQt GUI。

## 2. 目录结构

### 2.1 Server AutoLabel 目录

- [x] 新增 `src/server/autolabel/autolabel-engine.ts`
- [x] 新增 `src/server/autolabel/autolabel-types.ts`
- [x] 新增 `src/server/autolabel/autolabel-config.ts`
- [x] 新增 `src/server/autolabel/model-registry.ts`
- [x] 新增 `src/server/autolabel/phrase-normalizer.ts`
- [x] 新增 `src/server/autolabel/bbox-fusion.ts`
- [x] 新增 `src/server/autolabel/diagnostics.ts`
- [x] 新增 `src/server/autolabel/python-worker.ts`
- [x] 新增 `src/server/autolabel/image-path.ts`

### 2.2 Grounding 目录

- [x] 新增 `src/server/autolabel/grounding/grounding-adapter.ts`
- [x] 新增 `src/server/autolabel/grounding/gpt-vision-grounding-adapter.ts`
- [x] 新增 `src/server/autolabel/grounding/grounding-dino-adapter.ts`
- [x] 新增 `src/server/autolabel/grounding/florence2-adapter.ts`
- [x] 新增 `src/server/autolabel/grounding/remote-grounding-adapter.ts`

### 2.3 Segmentation 目录

- [x] 新增 `src/server/autolabel/segmentation/segmentation-adapter.ts`
- [x] 新增 `src/server/autolabel/segmentation/sam-local-adapter.ts`
- [x] 新增 `src/server/autolabel/segmentation/mobile-sam-local-adapter.ts`
- [x] 新增 `src/server/autolabel/segmentation/sam2-local-adapter.ts`
- [x] 新增 `src/server/autolabel/segmentation/remote-sam-adapter.ts`

### 2.4 Postprocess 目录

- [x] 新增 `src/server/autolabel/postprocess/mask-postprocess.ts`
- [x] 新增 `src/server/autolabel/postprocess/mask-storage.ts`
- [x] 新增 `src/server/autolabel/postprocess/mask-quality.ts`
- [x] 新增 `src/server/autolabel/postprocess/contour-extract.ts`

### 2.5 Python Worker 目录

- [x] 新增 `scripts/autolabel/requirements-autolabel.txt`
- [x] 新增 `scripts/autolabel/models.json`
- [x] 新增 `scripts/autolabel/download-models.ps1`
- [x] 新增 `scripts/autolabel/download-models.mjs`
- [x] 新增 `scripts/autolabel/check-autolabel-env.py`
- [x] 新增 `scripts/autolabel/sam_segment.py`
- [x] 新增 `scripts/autolabel/grounding_dino_detect.py`
- [x] 新增 `scripts/autolabel/florence2_detect.py`
- [x] 新增 `scripts/autolabel/mask_postprocess.py`
- [x] 新增 `scripts/autolabel/inspect_mask.py`

### 2.6 Runtime 目录

- [x] 创建 `.next/autolabel/` 作为临时工作目录。
- [x] 创建 `models/` 作为本地权重目录。
- [x] 创建 `public/uploads/layer-demo-masks/` 保存 mask overlay。
- [x] 创建 `public/uploads/layer-demo-cutouts/` 保存物体 cutout。
- [x] 创建 `public/uploads/layer-demo-metadata/` 保存调试 metadata。

## 3. Git 忽略规则

- [x] `.gitignore` 忽略 `.venv-autolabel/`。
- [x] `.gitignore` 忽略 `models/`。
- [x] `.gitignore` 忽略 `.next/autolabel/`。
- [x] `.gitignore` 忽略 `public/uploads/layer-demo-masks/`，除非明确要提交样例。
- [x] `.gitignore` 忽略 `public/uploads/layer-demo-cutouts/`，除非明确要提交样例。
- [x] `.gitignore` 忽略 `public/uploads/layer-demo-metadata/`，除非明确要提交样例。
- [x] `.gitignore` 保持 `.env.local` 被忽略。

## 4. 环境变量

### 4.1 `.env.example`

- [x] 增加 `AUTOLABEL_ENABLED=true`
- [x] 增加 `AUTOLABEL_MODE=hybrid`
- [x] 增加 `AUTOLABEL_PYTHON_PATH=.venv-autolabel/Scripts/python.exe`
- [x] 增加 `AUTOLABEL_MODEL_REGISTRY_PATH=scripts/autolabel/models.json`
- [x] 增加 `AUTOLABEL_TIMEOUT_MS=600000`
- [x] 增加 `AUTOLABEL_MAX_HOTSPOTS=6`
- [x] 增加 `AUTOLABEL_WORKSPACE_DIR=.next/autolabel`
- [x] 增加 `AUTOLABEL_GROUNDING_PROVIDER=auto`
- [x] 增加 `AUTOLABEL_GROUNDING_MIN_CONFIDENCE=0.25`
- [x] 增加 `AUTOLABEL_SEGMENTATION_PROVIDER=auto`
- [x] 增加 `AUTOLABEL_SEGMENTATION_MIN_AREA_RATIO=0.002`
- [x] 增加 `AUTOLABEL_SEGMENTATION_MAX_AREA_RATIO=0.35`
- [x] 增加 `AUTOLABEL_MASK_DILATE_PIXELS=2`
- [x] 增加 `AUTOLABEL_MASK_ERODE_PIXELS=0`
- [x] 增加 `AUTOLABEL_MASK_BLUR_RADIUS=1`
- [x] 增加 `AUTOLABEL_MASK_MIN_COMPONENT_AREA=64`
- [x] 增加 `AUTOLABEL_MASK_ALPHA=0.42`
- [x] 增加 `AUTOLABEL_REMOTE_GROUNDING_URL=`
- [x] 增加 `AUTOLABEL_REMOTE_GROUNDING_API_KEY=`
- [x] 增加 `AUTOLABEL_REMOTE_SAM_URL=`
- [x] 增加 `AUTOLABEL_REMOTE_SAM_API_KEY=`

### 4.2 配置读取

- [x] 实现 `readAutoLabelConfig()`。
- [x] `AUTOLABEL_ENABLED=false` 时完全跳过 mask 引擎。
- [x] `AUTOLABEL_MODE=local` 时只使用本地 Python。
- [x] `AUTOLABEL_MODE=remote` 时只使用远程 HTTP adapter。
- [x] `AUTOLABEL_MODE=hybrid` 时远程优先，本地 fallback。
- [x] 配置读取不进入客户端 bundle。
- [x] 配置错误只返回简化错误，不暴露本地绝对敏感路径之外的信息。

## 5. 类型改造

### 5.1 `types/layer-demo.ts`

- [x] 新增 `LayerDemoMaskAsset`
- [x] 新增 `LayerDemoGroundingResult`
- [x] 新增 `LayerDemoAutoLabelDiagnostics`
- [x] `LayerDemoHotspot` 新增 `grounding?: LayerDemoGroundingResult`
- [x] `LayerDemoHotspot` 新增 `mask?: LayerDemoMaskAsset`
- [x] `LayerDemoHotspot` 新增 `status`
- [x] `LayerDemoHotspot.source` 扩展为 `gpt_vision_bbox | grounded_sam_mask`
- [x] `LayerDemoDiagnostics` 新增 `autoLabel?: LayerDemoAutoLabelDiagnostics`
- [x] 保持旧 bbox 字段必填。
- [x] 保持旧前端在没有 mask 时仍可编译。

### 5.2 AutoLabel 内部类型

- [x] 定义 `AutoLabelInput`
- [x] 定义 `AutoLabelOutput`
- [x] 定义 `AutoLabelModelRegistry`
- [x] 定义 `GroundingAdapter`
- [x] 定义 `GroundingCandidate`
- [x] 定义 `SegmentationAdapter`
- [x] 定义 `SegmentationMask`
- [x] 定义 `MaskQuality`
- [x] 定义 `PythonWorkerResult`
- [x] 所有类型不使用 `any` 作为主结构。

## 6. Model Registry

### 6.1 `models.json`

- [x] 配置 `gpt_vision_bbox` grounding adapter。
- [x] 配置 `grounding_dino_swin_t` grounding adapter。
- [x] 配置 `florence2_base` grounding adapter。
- [x] 配置 `remote_grounding` grounding adapter。
- [x] 配置 `sam_vit_b` segmentation adapter。
- [x] 配置 `mobile_sam` segmentation adapter。
- [x] 配置 `sam_hq_vit_b` segmentation adapter。
- [x] 配置 `sam2_hiera_tiny` segmentation adapter。
- [x] 配置 `remote_sam` segmentation adapter。
- [x] 每个模型包含 `id`。
- [x] 每个模型包含 `type`。
- [x] 每个模型包含 `runtime`。
- [x] 每个模型包含 `enabled`。
- [x] 每个模型包含 `priority`。
- [x] 本地模型包含 `checkpointPath`。
- [x] SAM 模型包含 `modelType`。
- [x] GroundingDINO 包含 `configPath`。

### 6.2 Registry loader

- [x] 实现读取 `models.json`。
- [x] 实现 zod schema 校验。
- [x] 缺失 registry 文件时返回可读配置错误。
- [x] 模型 checkpoint 缺失时标记 `available=false`。
- [x] Python package 缺失时标记 `available=false`。
- [x] 远程 endpoint 未配置时标记 `available=false`。
- [x] 输出可用于 `/api/layer-demo/models`。

## 7. 模型下载和本地环境

### 7.1 Python venv

- [x] 新增脚本创建 `.venv-autolabel`。
- [x] 脚本使用 `AUTOLABEL_PYTHON_PATH` 或默认 `.venv-autolabel/Scripts/python.exe`。
- [x] 安装 `torch`。
- [x] 安装 `torchvision`。
- [x] 安装 `opencv-python`。
- [x] 安装 `pillow`。
- [x] 安装 `numpy`。
- [x] 安装 Meta 官方 `segment-anything`。
- [x] 可选安装 `mobile-sam`。
- [x] 可选安装 `sam2`。
- [x] 可选安装 `transformers` 和 `accelerate` 供 Florence-2 使用。
- [x] `check-autolabel-env.py` 能报告每个 package 是否可 import。

### 7.2 SAM 权重

- [x] 下载 `sam_vit_b_01ec64.pth` 到 `models/sam/sam_vit_b_01ec64.pth`。
- [x] 下载脚本检查文件存在。
- [x] 下载脚本检查文件大小明显大于 300MB。
- [x] 下载脚本支持断点/已存在跳过。
- [x] `models.json` 的 `sam_vit_b.checkpointPath` 指向该文件。
- [x] `check-autolabel-env.py` 能加载 SAM registry 并实例化 `vit_b`。

### 7.3 MobileSAM 权重

- [x] 下载 MobileSAM 权重到 `models/mobile-sam/mobile_sam.pt`。
- [x] 如果下载失败，不阻塞 SAM ViT-B。
- [x] `models.json` 的 `mobile_sam.checkpointPath` 指向该文件。
- [x] 可用时优先级高于 `sam_vit_b`。

### 7.4 SAM2 权重

- [x] 下载 SAM2 tiny 权重到 `models/sam2/sam2.1_hiera_tiny.pt` 或 registry 指定路径。
- [x] 下载 SAM2 对应 config。
- [x] 如果 SAM2 package 或 config 不可用，标记 unavailable。
- [x] 不让 SAM2 缺失阻塞 SAM ViT-B 路径。

### 7.5 GroundingDINO 权重

- [x] 下载 `groundingdino_swint_ogc.pth` 到 `models/grounding-dino/groundingdino_swint_ogc.pth`。
- [x] 下载或保存 `GroundingDINO_SwinT_OGC.py` 到 `models/grounding-dino/GroundingDINO_SwinT_OGC.py`。
- [x] 如果本地 GroundingDINO 编译失败，adapter 标记 unavailable。
- [x] GroundingDINO 不可用时，仍可用 GPT Vision bbox + SAM 生成 mask。

### 7.6 本地可用性验收

- [x] 运行 `python scripts/autolabel/check-autolabel-env.py` 能输出 `sam_vit_b: available`。
- [x] 运行 `python scripts/autolabel/check-autolabel-env.py` 能输出 Python、torch、opencv、pillow、numpy 版本。
- [x] `check-autolabel-env.py` 不打印 API key。
- [x] `check-autolabel-env.py` 不要求 GPU。
- [x] 无 GPU 时明确输出 `device=cpu`。

## 8. Python Worker 协议

### 8.1 输入协议

- [x] 定义 `.next/autolabel/{pageId}/segment-input.json`。
- [x] 输入包含 `imagePath`。
- [x] 输入包含 `imageWidth`。
- [x] 输入包含 `imageHeight`。
- [x] 输入包含 `device`。
- [x] 输入包含 `model`。
- [x] 输入包含 `hotspots`。
- [x] 每个 hotspot 包含 `id`。
- [x] 每个 hotspot 包含 `phrase`。
- [x] 每个 hotspot 包含归一化 `box`。
- [x] 输入包含 `postprocess`。
- [x] 输入包含 `outputDir`。

### 8.2 输出协议

- [x] 定义 `.next/autolabel/{pageId}/segment-output.json`。
- [x] 输出包含 `results`。
- [x] 每个 result 包含 `hotspotId`。
- [x] 每个 result 包含 `maskPath`。
- [x] 每个 result 可选包含 `cutoutPath`。
- [x] 每个 result 包含 `areaRatio`。
- [x] 每个 result 包含 `score`。
- [x] 每个 result 包含 `source`。
- [x] 每个 result 包含 `durationMs`。
- [x] 输出包含 `warnings`。
- [x] 输出包含总 `durationMs`。

### 8.3 Node 调用协议

- [x] 实现 `runPythonWorker()`。
- [x] 使用 `spawn` 调 Python。
- [x] 设置 cwd 为项目根目录。
- [x] 设置 timeout。
- [x] 截断 stdout/stderr 日志。
- [x] worker exit code 非 0 时返回结构化错误。
- [x] worker 超时时 kill 子进程。
- [x] worker 失败时不让整个 `/generate` 失败，进入 bbox fallback。

## 9. `sam_segment.py`

### 9.1 基础能力

- [x] 读取 `--input`。
- [x] 读取 `--output`。
- [x] 校验 image 文件存在。
- [x] 校验 checkpoint 文件存在。
- [x] 加载 SAM model。
- [x] 自动选择 `cpu` 或输入指定 device。
- [x] 用 OpenCV/Pillow 读取图片。
- [x] 将归一化 bbox 转成像素 `xyxy`。
- [x] 对全部 hotspot 批量生成 mask。
- [x] 每个 hotspot 选择 score 最高的 mask。
- [x] 保存整图尺寸 alpha mask PNG。
- [x] 保存整图尺寸 cutout PNG。
- [x] 写出 `segment-output.json`。

### 9.2 CPU 可运行要求

- [x] `sam_segment.py` 在 `torch.cuda.is_available() == false` 时仍能运行。
- [x] CPU 模式不使用 CUDA-only 代码。
- [x] CPU 模式允许慢，但必须有进度日志。
- [x] 单张 1536x864 图片最多处理 6 个热点。
- [x] worker 只加载一次模型，不为每个热点重复加载。

### 9.3 mask 输出要求

- [x] mask PNG 尺寸等于原图尺寸。
- [x] mask PNG 透明背景。
- [x] mask PNG 中目标物体区域为橙色半透明或白色 alpha，由后处理统一着色。
- [x] cutout PNG 尺寸等于原图尺寸。
- [x] cutout PNG 只保留目标物体像素，其余透明。
- [x] mask 文件名使用 `hotspotId`，不使用用户 prompt。

## 10. Mask Postprocess

### 10.1 后处理代码

- [x] 实现 largest connected component。
- [x] 实现 remove small components。
- [x] 实现 fill holes。
- [x] 实现 optional erosion。
- [x] 实现 optional dilation。
- [x] 实现 optional gaussian blur alpha edge。
- [x] 实现 mask bbox 计算。
- [x] 实现 area ratio 计算。
- [x] 实现 component count 计算。

### 10.2 质量过滤

- [x] `areaRatio < AUTOLABEL_SEGMENTATION_MIN_AREA_RATIO` 时 reject。
- [x] `areaRatio > AUTOLABEL_SEGMENTATION_MAX_AREA_RATIO` 时 reject。
- [x] component 太碎时 reject。
- [x] mask bbox 与 grounding bbox 偏移过大时 reject。
- [x] reject 后 hotspot 状态设为 `mask_failed`。
- [x] reject 后前端回退 bbox。
- [x] reject reason 写入 diagnostics。

### 10.3 视觉质量

- [x] mask 边缘不能是纯硬边锯齿。
- [x] hover 时 mask 不应遮住整张图。
- [x] selected 时 mask 比 hover 更明显。
- [x] mask 高亮颜色使用项目 primary 橙色体系。
- [x] mask 轮廓必须比 bbox 更贴近物体。

## 11. Phrase Normalizer

- [x] 实现 `normalizeGroundingPhrase()`。
- [x] 对 `boarding pass` 保留短语。
- [x] 对 `suitcase` 添加 alias `luggage`。
- [x] 对 `monitor` 添加 alias `screen`, `display`。
- [x] 对 `check-in counter` 添加 alias `counter`, `desk`。
- [x] 去掉不必要的方位词。
- [x] 去掉过长描述。
- [x] 输出 `primary`。
- [x] 输出 `aliases`。
- [x] 输出 `negativePhrases`。
- [x] normalizer 不调用外部 API。

## 12. Grounding Adapters

### 12.1 GPT Vision fallback adapter

- [x] 实现 `gpt-vision-grounding-adapter.ts`。
- [x] 输入 hotspot，直接返回已有 bbox。
- [x] source 标记为 `gpt_vision_bbox`。
- [x] confidence 使用 hotspot 原始 confidence。
- [x] 永远 available。

### 12.2 GroundingDINO adapter

- [x] 实现 `grounding-dino-adapter.ts`。
- [x] adapter 根据 registry 检查 checkpoint 和 config。
- [x] adapter 可调用 `grounding_dino_detect.py`。
- [x] 输出归一化 bbox。
- [x] 输出 confidence。
- [x] 多个候选时按 confidence 排序。
- [x] GroundingDINO 不可用时不影响 SAM fallback。

### 12.3 Florence2 adapter

- [x] 实现 `florence2-adapter.ts`。
- [x] adapter 检查 transformers 是否可用。
- [x] adapter 支持 CPU。
- [x] adapter 输出归一化 bbox。
- [x] adapter 与 GroundingDINO 共用 `GroundingAdapter` 接口。

### 12.4 Remote grounding adapter

- [x] 实现 `remote-grounding-adapter.ts`。
- [x] 使用 `AUTOLABEL_REMOTE_GROUNDING_URL`。
- [x] 使用 `AUTOLABEL_REMOTE_GROUNDING_API_KEY`。
- [x] 请求不包含完整 API key 日志。
- [x] 远程失败时 fallback 到本地或 GPT Vision bbox。

## 13. BBox Fusion

- [x] 实现 `boxIou()`。
- [x] 实现面积过滤。
- [x] 实现边界 clamp。
- [x] grounding confidence 太低时用 VLM bbox。
- [x] grounding bbox 面积过大时用 VLM bbox。
- [x] grounding bbox 面积过小时用 VLM bbox。
- [x] grounding bbox 与 VLM bbox IoU 合理时用 grounding bbox。
- [x] grounding 高置信但 IoU 低时可用 grounding bbox，但写 warning。
- [x] fusion 结果写入 `hotspot.grounding`。

## 14. Segmentation Adapters

### 14.1 SAM local adapter

- [x] 实现 `sam-local-adapter.ts`。
- [x] adapter 检查 Python worker。
- [x] adapter 检查 SAM package。
- [x] adapter 检查 SAM checkpoint。
- [x] adapter 调用 `sam_segment.py`。
- [x] adapter 解析 `segment-output.json`。
- [x] adapter 返回 `SegmentationMask[]`。

### 14.2 MobileSAM adapter

- [x] 实现 `mobile-sam-local-adapter.ts`。
- [x] adapter 检查 MobileSAM package。
- [x] adapter 检查 MobileSAM checkpoint。
- [x] 可用时优先级高于 SAM ViT-B。
- [x] 不可用时不阻塞 SAM ViT-B。

### 14.3 SAM2 adapter

- [x] 实现 `sam2-local-adapter.ts`。
- [x] adapter 检查 sam2 package。
- [x] adapter 检查 SAM2 checkpoint。
- [x] adapter 检查 config。
- [x] 当前只做 image predictor，不做视频 tracking。
- [x] 不可用时不阻塞 SAM ViT-B。

### 14.4 Remote SAM adapter

- [x] 实现 `remote-sam-adapter.ts`。
- [x] 使用 `AUTOLABEL_REMOTE_SAM_URL`。
- [x] 使用 `AUTOLABEL_REMOTE_SAM_API_KEY`。
- [x] 支持发送 imageUrl。
- [x] 支持发送 bbox list。
- [x] 支持接收 mask base64 或 mask URL。
- [x] 远程失败时 fallback 本地 SAM。

## 15. AutoLabel Engine

### 15.1 主入口

- [x] 实现 `runAutoLabelEngine(input)`。
- [x] 接收 `pageId`。
- [x] 接收 `imageUrl`。
- [x] 接收 `imageBuffer`。
- [x] 接收 `imageWidth`。
- [x] 接收 `imageHeight`。
- [x] 接收 candidate hotspots。
- [x] 根据 config 判断是否启用。
- [x] 根据 registry 选择 grounding adapter。
- [x] 根据 registry 选择 segmentation adapter。
- [x] 最多处理 `AUTOLABEL_MAX_HOTSPOTS` 个热点。

### 15.2 调度策略

- [x] 每个 hotspot 独立处理。
- [x] 单个 hotspot grounding 失败不影响其他 hotspot。
- [x] 单个 hotspot segmentation 失败不影响其他 hotspot。
- [x] 全部 segmentation 失败时，整个页面仍返回 bbox。
- [x] 处理结果保持原 hotspot 顺序。
- [x] diagnostics 记录每个阶段耗时。

### 15.3 输出合并

- [x] mask 成功时 `status=mask_generated`。
- [x] mask 成功时 `source=grounded_sam_mask`。
- [x] grounding 失败但 SAM 使用 VLM bbox 成功时，仍可 `mask_generated`，但 diagnostics 写 fallback。
- [x] mask 失败时 `status=mask_failed`。
- [x] grounding 失败且 mask 未跑时 `status=grounding_failed`。
- [x] bbox fallback 时 `status=bbox_only`。

## 16. Storage

- [x] 实现 `persistMaskAsset()`。
- [x] mask 保存到 `public/uploads/layer-demo-masks/{year}/{month}/{pageId}/{hotspotId}.png`。
- [x] cutout 保存到 `public/uploads/layer-demo-cutouts/{year}/{month}/{pageId}/{hotspotId}.png`。
- [x] metadata 保存到 `public/uploads/layer-demo-metadata/{year}/{month}/{pageId}.json`。
- [x] 本地 storage 使用现有项目风格。
- [x] 七牛 storage 复用 `persistImageBuffer`。
- [x] 保存失败时该 hotspot fallback bbox。
- [x] 用户 prompt 不进入文件路径。

## 17. API 改造

### 17.1 `POST /api/layer-demo/generate`

- [x] 生成图片后继续调用 GPT Vision 规划 hotspots。
- [x] filter hotspots 后调用 `runAutoLabelEngine()`。
- [x] 返回热点包含 `mask` 字段。
- [x] 返回 diagnostics 包含 `autoLabel`。
- [x] AutoLabel 失败不让 image 结果丢失。
- [x] API 响应不包含本地模型绝对路径。
- [x] API 响应不包含 API key。

### 17.2 `GET /api/layer-demo/models`

- [x] 新增 route。
- [x] 返回 grounding 模型可用性。
- [x] 返回 segmentation 模型可用性。
- [x] 返回 checkpoint 缺失原因。
- [x] 返回 package 缺失原因。
- [x] 不返回 API key。

### 17.3 `POST /api/layer-demo/autolabel`

- [x] 新增 route。
- [x] 输入已有 `imageUrl` 和 hotspots。
- [x] 不重新生成图片。
- [x] 只跑 AutoLabel Engine。
- [x] 用于调试 mask。
- [x] 返回 maskUrl。

### 17.4 `POST /api/layer-demo/remask`

- [x] 新增 route。
- [x] 输入 `pageId`。
- [x] 输入 `hotspotId`。
- [x] 输入 bbox。
- [x] 可选指定 provider。
- [x] 只重跑单个 hotspot mask。
- [x] 返回单个 mask result。

## 18. 前端 Canvas 改造

### 18.1 状态

- [x] `LayerDemoCanvas` 新增 `hoveredHotspotId`。
- [x] `LayerDemoCanvas` 计算 `activeHotspot = hoveredHotspot ?? selectedHotspot`。
- [x] hover 进入 button 时设置 hovered。
- [x] hover 离开 button 时清空 hovered。
- [x] click 仍更新 selected。

### 18.2 Mask overlay

- [x] 有 `activeHotspot.mask.maskUrl` 时渲染整图尺寸 mask overlay。
- [x] mask overlay 使用 `absolute inset-0`。
- [x] mask overlay 使用 `object-fill`。
- [x] mask overlay `pointer-events-none`。
- [x] mask overlay 不放进 bbox button 内裁切。
- [x] mask overlay 与原图完全对齐。

### 18.3 BBox fallback

- [x] 没有 maskUrl 时使用当前 bbox 高亮。
- [x] mask 失败对象仍可 hover。
- [x] bbox fallback 的视觉明显区别于 mask 模式。
- [x] selected bbox fallback 仍可见。

### 18.4 轮廓视觉

- [x] hover 到 `passport` 时显示护照轮廓，不显示整块大矩形。
- [x] hover 到 `suitcase` 时显示行李箱轮廓，不显示整块大矩形。
- [x] hover 到 `boarding pass` 时显示票据轮廓，不显示整块大矩形。
- [x] mask 高亮不能遮住整个场景。
- [x] mask 高亮不能偏移到物体外明显位置。
- [x] 轮廓颜色与当前项目暖橙 primary 体系一致。

## 19. Feedback Panel 改造

- [x] 显示 `status`。
- [x] 显示 grounding provider。
- [x] 显示 segmentation provider。
- [x] 显示 mask area ratio。
- [x] 显示 mask score。
- [x] 显示 fallback reason。
- [x] 对 `mask_generated` 显示“已分割”。
- [x] 对 `bbox_only` 显示“矩形回退”。
- [x] 对 `mask_failed` 显示失败原因。
- [x] 不显示本地 checkpoint 绝对路径。

## 20. Workbench 改造

- [x] 生成中状态文案改为“正在生成插画并分割对象，可能需要 2-5 分钟”。
- [x] diagnostics 区展示 AutoLabel 总耗时。
- [x] diagnostics 区展示 mask 数量。
- [x] diagnostics 区展示 fallback 数量。
- [x] diagnostics 区展示 segmentation provider。
- [x] diagnostics 区展示 grounding provider。
- [x] 如果没有任何 mask，页面明确提示“本次只得到矩形回退”。
- [x] 支持重新生成。
- [x] 支持清空结果。

## 21. 本地模型可跑验收

- [x] `.venv-autolabel` 创建完成。
- [x] `AUTOLABEL_PYTHON_PATH` 指向可运行 Python。
- [x] `scripts/autolabel/check-autolabel-env.py` 运行成功。
- [x] `models/sam/sam_vit_b_01ec64.pth` 存在。
- [x] SAM ViT-B checkpoint 能被 Python 加载。
- [x] `sam_segment.py` 能读取一张本地图片和一个 bbox。
- [x] `sam_segment.py` 能输出 mask PNG。
- [x] 输出 mask PNG 是整图尺寸。
- [x] 输出 mask PNG 有透明背景和目标 alpha。
- [x] 本地无 GPU 时仍然能跑通。

## 22. 单图 AutoLabel 验收

使用已经生成过的机场图，不重新生成图片。

- [x] 调 `/api/layer-demo/autolabel` 能返回 200。
- [x] 返回至少 3 个 `mask_generated`。
- [x] 返回结果包含 `passport.mask.maskUrl`。
- [x] 返回结果包含 `suitcase.mask.maskUrl`。
- [x] 返回结果包含 `boarding pass` 或同类对象的 `mask.maskUrl`。
- [x] 每个 `mask.maskUrl` 浏览器可访问。
- [x] 每个 mask 图片尺寸与原图一致。
- [x] diagnostics 中 `maskCount >= 3`。
- [x] diagnostics 中 `fallbackCount` 可见。

## 23. `/layer-demo` 页面验收

- [x] 页面能打开。
- [x] 输入 `机场值机英语场景` 能生成图片。
- [x] 生成结果至少有 4 个热点。
- [x] 生成结果至少 3 个热点有 mask。
- [x] 鼠标移动到护照区域，护照物体轮廓清楚高亮。
- [x] 鼠标移动到行李箱区域，行李箱物体轮廓清楚高亮。
- [x] 鼠标移动到登机牌/票据区域，票据物体轮廓清楚高亮。
- [x] 轮廓不是纯矩形。
- [x] 点击 mask 物体后，右侧反馈面板更新。
- [x] 鼠标从一个物体移到另一个物体，mask overlay 能切换。
- [x] 没有 mask 的物体仍显示 bbox fallback。
- [x] 页面没有因为 Python worker 慢而卡死。

## 24. 视觉验收标准

- [x] mask 覆盖目标主体的主要区域。
- [x] mask 不覆盖目标周围大片背景。
- [x] mask 不覆盖明显无关物体。
- [x] mask 边缘肉眼看起来贴近物体边缘。
- [x] 小碎片被后处理清掉。
- [x] 透明度不会让原图完全看不清。
- [x] selected 状态比 hover 状态更明确。
- [x] mask 与原图没有明显错位。
- [x] 移动端不出现 overlay 拉伸错位。
- [x] 桌面端不出现 overlay 拉伸错位。

## 25. 失败回退验收

- [x] 删除 SAM checkpoint 后，`/api/layer-demo/models` 显示 `sam_vit_b unavailable`。
- [x] SAM unavailable 时 `/layer-demo` 仍能返回 bbox 热点。
- [x] 单个热点 mask 失败时，其他热点 mask 不受影响。
- [x] 全部热点 mask 失败时，页面仍显示图片。
- [x] 全部热点 mask 失败时，页面显示“矩形回退”提示。
- [x] Python worker 超时后，API 不永久挂起。
- [x] Python worker stderr 不泄露 API key。

## 26. 性能和队列约束

- [x] 单次最多分割 6 个热点。
- [x] Python worker 一次加载模型处理全部热点。
- [x] 不为每个热点单独加载 SAM。
- [x] Node 调 Python 有总 timeout。
- [x] 分割耗时写入 diagnostics。
- [x] 页面文案允许 2-5 分钟等待。
- [x] 自动标注临时文件按 pageId 隔离。

## 27. 安全和边界

- [x] 用户输入不进入文件路径。
- [x] API key 不进入 model registry。
- [x] API key 不进入 diagnostics。
- [x] checkpoint 路径不返回给客户端。
- [x] Python worker 不执行用户输入拼接的 shell。
- [x] Node spawn 使用参数数组，不拼接命令字符串。
- [x] 自动标注只处理项目生成或明确传入的图片。
- [x] 不改数据库 schema。
- [x] 不新增前端大型依赖。
- [x] Python 大依赖只放在 `.venv-autolabel`。

## 28. 代码级完成定义

- [x] AutoLabel Engine 类型完成。
- [x] Model Registry 完成。
- [x] Python worker wrapper 完成。
- [x] SAM segmentation worker 完成。
- [x] Mask postprocess 完成。
- [x] Mask storage 完成。
- [x] `generate` 链路接入 AutoLabel Engine。
- [x] `/models` API 完成。
- [x] `/autolabel` API 完成。
- [x] `/remask` API 完成。
- [x] Canvas mask overlay 完成。
- [x] Feedback diagnostics 完成。
- [x] `.env.example` 完成。
- [x] `.gitignore` 完成。
- [x] 模型下载脚本完成。
- [x] 本地环境检查脚本完成。

## 29. 人工验收完成定义

这部分是人工在浏览器里确认，不写成自动测试。

- [x] 本地模型已经由脚本下载完成。
- [x] 本地 Python worker 能跑出 mask。
- [x] `/layer-demo` 一次完整生成能得到图片。
- [x] AI 至少把 3 个具体物品切出来。
- [x] 鼠标移动到具体物品上，显示的是物品轮廓。
- [x] 轮廓清楚到肉眼能看出是该物体。
- [x] 不是只显示矩形框。
- [x] 点击该物品后，反馈面板内容和该物品一致。
- [x] mask 失败时 fallback 行为可接受。
- [x] 整体体验比当前 bbox 版本有明显提升。

## 30. 参考来源

- X-AnyLabeling：用于参考模型调度、自动标注、远程推理、多模型支持思路。
- Meta Segment Anything：用于 SAM box prompt 分割和 ViT-B checkpoint。
- Meta SAM2：用于后续 SAM2 image predictor / video tracking 升级。
- GroundingDINO：用于 text phrase grounding 到 bbox。

## 31. 2026-05-03 修复验收记录

- [x] 修复 GroundingDINO 在 Windows CPU 环境加载 fast tokenizer 时 `access violation` 直接退出的问题。
- [x] `grounding_dino_detect.py` 强制使用 slow BERT tokenizer，Python worker 可稳定输出 JSON。
- [x] GroundingDINO 支持 batch input，一次加载模型处理多个热点。
- [x] AutoLabel Engine 默认调度改为 `grounding_dino_swin_t + sam2_hiera_tiny` 优先。
- [x] GroundingDINO 候选选择结合 GPT Vision 初始框、文本匹配和候选置信度，不只拿最高分候选。
- [x] 当融合后实际使用 GPT Vision bbox 时，`grounding.source` 如实返回 `gpt_vision_bbox`。
- [x] 重新标注输入会清理旧 `mask` / `grounding` / `fallbackReason`，避免旧 mask 污染新结果。
- [x] 增加 `mask_low_bbox_coverage` 质量门槛，低覆盖率 mask 不再冒充成功。
- [x] 验证 `/api/layer-demo/models`：`grounding_dino_swin_t`、`sam2_hiera_tiny` 均 available。
- [x] 验证默认 `/api/layer-demo/autolabel` 3 对象：`passport`、`boarding pass`、`luggage tag` 均返回 `mask_generated`，provider 为 `grounding_dino_swin_t + sam2_hiera_tiny`。
- [x] 验证高质量对象：`passport` mask `bboxCoverage=0.9842`，`boarding pass` mask `bboxCoverage=0.9827`。
- [x] 验证低质量对象：`suitcase` 在 `bboxCoverage=0.1121` 时返回 `mask_failed` 且 `hasMask=false`，前端会回退到 bbox。
- [x] 验证代码层面：`npm run lint` 通过。
